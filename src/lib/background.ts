import { GenerationJob } from "@/models/GenerationJob";
import { failJob } from "./jobs";
import { attemptsOf } from "./providers";

/**
 * Run a generation after the HTTP response has been sent.
 *
 * Long jobs (HD video, 10-minute songs) can take minutes, longer than the
 * reverse proxy keeps a request open. The route answers 202 with the job id at
 * once and the client polls GET /api/jobs/:id. Any failure is recorded on the
 * job (which refunds the reserved credits) instead of being lost.
 */
export function runInBackground(jobId: string, work: () => Promise<unknown>, cleanup?: () => void) {
  void (async () => {
    try {
      await work();
    } catch (err) {
      try {
        cleanup?.();
        const j = await GenerationJob.findById(jobId).select("status");
        if (j && j.status === "running") {
          await failJob(jobId, err instanceof Error ? err.message : "Generation failed", attemptsOf(err));
        }
      } catch (e) {
        console.error("[background] could not record failure for job", jobId, e);
      }
    }
  })();
}
