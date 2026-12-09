import { NextResponse } from "next/server";
import fs from "fs";
import crypto from "crypto";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Generation } from "@/models/Generation";
import { GenerationJob } from "@/models/GenerationJob";
import { getSession } from "@/lib/auth";
import { getKey } from "@/lib/keys";
import { generateImage, generateVideo, removeBackground, normalizeVideoQuality, normalizeImageQuality } from "@/lib/leonardo";
import { getOwnedAsset, leonardoRefId } from "@/lib/assets";
import { routeModels, estimateCredits, runRouted, attemptsOf, billableCredits, qualityFactor } from "@/lib/providers";
import { startJob, finishJob, failJob, heartbeat, recoverStaleJobs, JobError } from "@/lib/jobs";
import { errorResponse } from "@/lib/http";
import { toGeneration } from "@/lib/serialize";
import { dimsFor } from "@/lib/media";
import { generationMediaFile } from "@/lib/storage";
import { logActivity } from "@/lib/activity";

export const maxDuration = 600;

type Mode = "image" | "photoshoot" | "video";

/**
 * Product Studio: turn an uploaded product photo into ad images or an ad video.
 *   mode "image"      — product-to-image (product reference + prompt)
 *   mode "photoshoot" — remove the product's background, optional new backdrop
 *   mode "video"      — product-to-video (product as the opening frame)
 * All paths go through the credit ledger (reserve → settle/refund).
 */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  let jobId: string | null = null;
  let mediaPath = "";
  try {
    const body = await req.json();
    const mode: Mode = ["image", "photoshoot", "video"].includes(body.mode) ? body.mode : "image";
    const prompt = String(body.prompt || "").trim();
    const aspectRatio = ["16:9", "9:16", "1:1", "4:5"].includes(body.aspectRatio) ? body.aspectRatio : "1:1";
    const duration = Math.round(Math.min(Math.max(Number(body.duration) || 5, 4), 15));
    const videoQuality = normalizeVideoQuality(body.quality);
    const imageQuality = normalizeImageQuality(body.quality);
    const numImages = Math.min(4, Math.max(1, Number(body.numImages) || 2));
    const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined;

    if (mode !== "photoshoot" && prompt.length < 3) {
      return NextResponse.json({ error: "Describe the ad you want from your product." }, { status: 400 });
    }

    await connectDB();
    await recoverStaleJobs();
    const user = await User.findById(session.id);
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    // Resolve the product asset (owner-only). Required for every mode.
    const product = await getOwnedAsset(session.id, String(body.productAssetId || ""));
    const background = body.backgroundAssetId
      ? await getOwnedAsset(session.id, String(body.backgroundAssetId))
      : null;

    const apiKey = await getKey("LEONARDO_API_KEY");
    const task = mode === "video" ? "video" : "image";
    const units = mode === "video" ? duration * qualityFactor("video", videoQuality)
      : mode === "image" ? numImages * qualityFactor("image", imageQuality) : 1;
    const models = await routeModels({ task, plan: user.plan });
    const estimate = estimateCredits(models, units);

    const { job, duplicate } = await startJob({
      userId: session.id,
      task,
      estimate,
      provider: models[0].provider,
      modelKey: models[0].key,
      idempotencyKey,
    });
    jobId = String(job._id);
    if (duplicate) {
      const gid = (job.meta as { generationId?: string } | undefined)?.generationId;
      if (job.status === "succeeded" && gid) {
        const gen = await Generation.findById(gid);
        const fresh = await User.findById(session.id).select("credits");
        if (gen) return NextResponse.json({ generation: toGeneration(gen), credits: fresh?.credits ?? 0 });
      }
      return NextResponse.json({ error: "This request is already being processed.", code: "duplicate" }, { status: 409 });
    }

    const [w, h] = dimsFor(aspectRatio === "4:5" ? "9:16" : aspectRatio);
    const real = models[0].provider !== "mock" && Boolean(apiKey);

    let outputs: string[] = [];
    let thumbnail = "";
    let kind: "image" | "video" = mode === "video" ? "video" : "image";

    const routed = await runRouted({
      models,
      maxAttempts: job.maxAttempts,
      timeoutMs: mode === "video" ? 560_000 : 280_000,
      beat: () => heartbeat(jobId!),
      run: async (m) => {
        const useReal = m.provider !== "mock" && Boolean(apiKey);
        const refId = useReal ? await leonardoRefId(product, apiKey) : "";

        if (mode === "photoshoot") {
          const bgId = useReal && background ? await leonardoRefId(background, apiKey) : undefined;
          try {
            const r = await removeBackground(useReal ? apiKey : "", refId || String(product._id), {
              backgroundId: bgId,
              bgColor: typeof body.bgColor === "string" ? body.bgColor : undefined,
            });
            return { outputs: [r.url], thumbnail: r.url, providerJobId: "removebg", mock: r.mock };
          } catch (e) {
            // Background removal isn't available on every Leonardo plan. Fall back
            // to a reference-guided clean studio shot so the user still gets a result.
            if (!useReal) throw e;
            const r = await generateImage({
              prompt: prompt || "the product on a clean, seamless studio background, soft professional lighting, centered, e-commerce product photo",
              width: w,
              height: h,
              numImages: 1,
              apiKey,
              references: refId ? [{ id: refId, type: "UPLOADED", strength: "HIGH" }] : undefined,
            });
            return r;
          }
        }
        if (mode === "video") {
          const r = await generateVideo({
            prompt,
            duration,
            aspectRatio: aspectRatio === "4:5" ? "9:16" : aspectRatio,
            apiKey: useReal ? apiKey : "",
            quality: videoQuality,
            startFrameId: refId || undefined,
          });
          return r;
        }
        // product-to-image
        const r = await generateImage({
          prompt,
          width: w,
          height: h,
          numImages,
          quality: imageQuality,
          apiKey: useReal ? apiKey : "",
          references: refId ? [{ id: refId, type: "UPLOADED", strength: "HIGH" }] : undefined,
        });
        return r;
      },
    });

    outputs = routed.result.outputs;
    thumbnail = routed.result.thumbnail;
    if (!outputs.length) throw new JobError("The provider returned no output.", 502, "empty");

    // Video: download the provider mp4 to our storage and serve it via /api/media.
    if (mode === "video" && real && /^https?:/.test(outputs[0])) {
      const name = `${crypto.randomUUID()}.mp4`;
      mediaPath = generationMediaFile(session.id, name);
      const resp = await fetch(outputs[0]);
      if (!resp.ok) throw new Error("Could not download the generated video.");
      fs.writeFileSync(mediaPath, Buffer.from(await resp.arrayBuffer()));
      outputs = [`/api/media/${name}`];
    }

    const fin = await finishJob(jobId, {
      actualCredits: billableCredits(routed.model, units, routed.result.mock),
      providerJobId: routed.result.providerJobId,
      attempts: routed.attempts,
      latencyMs: routed.latencyMs,
      modelKey: routed.model.key,
      provider: routed.model.provider,
      fallbackFrom: routed.fallbackFrom,
    });

    const gen = await Generation.create({
      user: user._id,
      kind,
      prompt: prompt || `Product photoshoot · ${product.name || "product"}`,
      model: routed.model.name,
      aspectRatio,
      duration: mode === "video" ? duration : 0,
      status: "completed",
      outputs,
      thumbnail,
      creditsUsed: fin.actualCredits,
      providerJobId: routed.result.providerJobId,
      mock: routed.result.mock,
    });
    await GenerationJob.updateOne({ _id: jobId }, { $set: { meta: { generationId: String(gen._id), source: `product:${mode}` } } });

    await logActivity(user.email, "product.generate", String(gen._id), { changes: [`${mode} · ${product.name || "product"}`] });

    const fresh = await User.findById(session.id).select("credits");
    return NextResponse.json({ generation: toGeneration(gen), credits: fresh?.credits ?? 0 });
  } catch (err) {
    if (mediaPath) fs.rmSync(mediaPath, { force: true });
    if (jobId) {
      const j = await GenerationJob.findById(jobId).select("status");
      if (j && j.status === "running") {
        await failJob(jobId, err instanceof Error ? err.message : "Generation failed", attemptsOf(err));
      }
    }
    return errorResponse(err);
  }
}
