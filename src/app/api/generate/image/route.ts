import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Generation } from "@/models/Generation";
import { GenerationJob } from "@/models/GenerationJob";
import { getSession } from "@/lib/auth";
import { generateImage, normalizeImageQuality } from "@/lib/leonardo";
import { runInBackground } from "@/lib/background";
import { getKey } from "@/lib/keys";
import { routeModels, estimateCredits, runRouted, attemptsOf, billableCredits, qualityFactor } from "@/lib/providers";
import { startJob, finishJob, failJob, heartbeat, recoverStaleJobs } from "@/lib/jobs";
import { errorResponse } from "@/lib/http";
import { toGeneration } from "@/lib/serialize";

export const maxDuration = 300;

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to generate." }, { status: 401 });
  }

  let jobId: string | null = null;
  try {
    const body = await req.json();
    const { prompt, aspectRatio, idempotencyKey, imageCount: rawCount } = body;
    const count = Math.min(4, Math.max(1, Number(rawCount) || 1));
    const quality = normalizeImageQuality(body.quality);
    const negativePrompt = typeof body.negativePrompt === "string" ? body.negativePrompt.trim().slice(0, 1000) : "";
    const background = body.async === true;
    if (!prompt || String(prompt).trim().length < 3) {
      return NextResponse.json(
        { error: "Write a slightly longer prompt to generate." },
        { status: 400 }
      );
    }

    await connectDB();
    await recoverStaleJobs();
    const user = await User.findById(session.id);
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const models = await routeModels({ task: "image", plan: user.plan });
    const factor = qualityFactor("image", quality);
    const estimate = estimateCredits(models, count * factor);

    const { job, duplicate } = await startJob({
      userId: session.id,
      task: "image",
      estimate,
      provider: models[0].provider,
      modelKey: models[0].key,
      idempotencyKey: typeof idempotencyKey === "string" ? idempotencyKey : undefined,
    });
    jobId = String(job._id);

    if (duplicate) {
      const gid = (job.meta as { generationId?: string } | undefined)?.generationId;
      if (job.status === "succeeded" && gid) {
        const gen = await Generation.findById(gid);
        const fresh = await User.findById(session.id).select("credits");
        if (gen) return NextResponse.json({ generation: toGeneration(gen), credits: fresh?.credits ?? 0 });
      }
      if (background && job.status === "running") return NextResponse.json({ jobId, status: "running" }, { status: 202 });
      return NextResponse.json(
        { error: "This request is already being processed.", code: "duplicate" },
        { status: 409 }
      );
    }

    const [w, h] = dimsFor(aspectRatio);
    const id = jobId;
    const work = async () => {
      const apiKey = await getKey("LEONARDO_API_KEY");
      const routed = await runRouted({
        models,
        maxAttempts: job.maxAttempts,
        timeoutMs: quality === "ultra" ? 280_000 : 170_000,
        beat: () => heartbeat(id),
        run: (m) =>
          generateImage({
            prompt,
            width: w,
            height: h,
            numImages: count,
            quality,
            negativePrompt,
            apiKey: m.provider === "mock" ? "" : apiKey,
          }),
      });
      const result = routed.result;

      const fin = await finishJob(id, {
        actualCredits: billableCredits(routed.model, count * factor, result.mock),
        providerJobId: result.providerJobId,
        attempts: routed.attempts,
        latencyMs: routed.latencyMs,
        modelKey: routed.model.key,
        provider: routed.model.provider,
        fallbackFrom: routed.fallbackFrom,
      });

      const gen = await Generation.create({
        user: user._id,
        kind: "image",
        prompt,
        model: result.modelUsed && !result.mock ? `Leonardo ${result.modelUsed} · ${quality}` : routed.model.name,
        aspectRatio: aspectRatio || "1:1",
        status: "completed",
        outputs: result.outputs,
        thumbnail: result.thumbnail,
        creditsUsed: fin.actualCredits,
        providerJobId: result.providerJobId,
        mock: result.mock,
      });
      await GenerationJob.updateOne({ _id: id }, { $set: { meta: { generationId: String(gen._id) } } });
      return gen;
    };

    if (background) {
      runInBackground(id, work);
      return NextResponse.json({ jobId: id, status: "running" }, { status: 202 });
    }
    const gen = await work();
    const fresh = await User.findById(session.id).select("credits");
    return NextResponse.json({ generation: toGeneration(gen), credits: fresh?.credits ?? 0 });
  } catch (err) {
    if (jobId) {
      const j = await GenerationJob.findById(jobId).select("status");
      if (j && j.status === "running") {
        await failJob(jobId, err instanceof Error ? err.message : "Generation failed", attemptsOf(err));
      }
    }
    return errorResponse(err);
  }
}

function dimsFor(ar?: string): [number, number] {
  switch (ar) {
    case "16:9":
      return [1024, 576];
    case "9:16":
      return [576, 1024];
    case "4:3":
      return [1024, 768];
    case "3:4":
      return [768, 1024];
    case "4:5":
      return [819, 1024];
    default:
      return [1024, 1024];
  }
}
