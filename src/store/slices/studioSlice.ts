import { createSlice, createAsyncThunk, type PayloadAction } from "@reduxjs/toolkit";

export type GenKind = "image" | "video" | "audio";

export interface Generation {
  _id: string;
  kind: GenKind;
  prompt: string;
  status: "queued" | "processing" | "completed" | "failed";
  outputs: string[];
  thumbnail?: string;
  model?: string;
  creditsUsed?: number;
  aspectRatio?: string;
  createdAt: string;
  mock?: boolean;
}

interface StudioState {
  items: Generation[];
  loading: boolean;
  generating: boolean;
  error: string | null;
}

const initialState: StudioState = {
  items: [],
  loading: false,
  generating: false,
  error: null,
};

export const fetchGenerations = createAsyncThunk(
  "studio/fetch",
  async (kind: GenKind | "all" = "all") => {
    const q = kind === "all" ? "" : `?kind=${kind}`;
    const res = await fetch(`/api/generations${q}`);
    if (!res.ok) throw new Error("Failed to load creations");
    const data = await res.json();
    return data.items as Generation[];
  }
);

/** Wait for a background generation job to finish (studios poll every 3s). */
export async function waitForJob<T = { generation: Generation; credits: number; result?: unknown }>(
  jobId: string,
  opts: { timeoutMs?: number; onTick?: (elapsedSec: number) => void } = {}
): Promise<T> {
  const t0 = Date.now();
  const limit = opts.timeoutMs ?? 15 * 60 * 1000;
  let misses = 0;
  while (Date.now() - t0 < limit) {
    await new Promise((r) => setTimeout(r, 3000));
    opts.onTick?.(Math.round((Date.now() - t0) / 1000));
    let data: { status?: string; error?: string } & Record<string, unknown>;
    try {
      const res = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
      data = await res.json();
      if (!res.ok) throw new Error(String(data?.error || res.status));
      misses = 0;
    } catch (e) {
      // brief network / proxy blips: keep polling for a while
      if (++misses > 10) throw e instanceof Error ? e : new Error("Lost contact with the server.");
      continue;
    }
    if (data.status === "succeeded") return data as unknown as T;
    if (data.status === "failed") throw new Error(String(data.error || "Generation failed"));
  }
  throw new Error("This is taking longer than usual. It will appear in My Creations when it finishes.");
}

/** POST a generation request in background mode and wait for the result. */
export async function postAndWait<T = { generation: Generation; credits: number; result?: unknown }>(
  url: string,
  body: Record<string, unknown>,
  opts: { onTick?: (elapsedSec: number) => void } = {}
): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, async: true }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Generation failed");
  if (res.status === 202 && data.jobId) return waitForJob<T>(data.jobId, opts);
  return data as T;
}

export const createGeneration = createAsyncThunk(
  "studio/create",
  async (payload: {
    kind: GenKind;
    prompt: string;
    aspectRatio?: string;
    model?: string;
    duration?: number;
    imageCount?: number;
    quality?: string;
    nativeAudio?: boolean;
    negativePrompt?: string;
    withVoice?: boolean;
    voiceText?: string;
    voiceName?: string;
    voiceStyle?: string;
    idempotencyKey?: string;
  }) => {
    const data = await postAndWait<{ generation: Generation; credits: number }>(
      `/api/generate/${payload.kind}`,
      payload as unknown as Record<string, unknown>
    );
    if (!data.generation) throw new Error("Generation finished without an output.");
    return data;
  }
);

const studioSlice = createSlice({
  name: "studio",
  initialState,
  reducers: {
    prependGeneration(state, action: PayloadAction<Generation>) {
      state.items.unshift(action.payload);
    },
    clearStudioError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchGenerations.pending, (s) => {
        s.loading = true;
      })
      .addCase(fetchGenerations.fulfilled, (s, a) => {
        s.loading = false;
        s.items = a.payload;
      })
      .addCase(fetchGenerations.rejected, (s, a) => {
        s.loading = false;
        s.error = a.error.message || null;
      })
      .addCase(createGeneration.pending, (s) => {
        s.generating = true;
        s.error = null;
      })
      .addCase(createGeneration.fulfilled, (s, a) => {
        s.generating = false;
        s.items.unshift(a.payload.generation);
      })
      .addCase(createGeneration.rejected, (s, a) => {
        s.generating = false;
        s.error = a.error.message || "Generation failed";
      });
  },
});

export const { prependGeneration, clearStudioError } = studioSlice.actions;
export default studioSlice.reducer;
