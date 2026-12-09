import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import { Readable } from "stream";

/* ------------------------------------------------------------------ *
 * FFmpeg wrapper. The binary is looked up in this order:
 *   $FFMPEG_PATH → ./bin/ffmpeg → /usr/local/bin → /usr/bin → $PATH
 * Every command runs single-threaded so it fits shared-hosting limits.
 * ------------------------------------------------------------------ */

interface Bins {
  ffmpeg: string;
  ffprobe: string;
  version: string;
}
let bins: Bins | null | undefined;

function exec(bin: string, args: string[], timeoutMs = 120_000) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    let stdout = "";
    let stderr = "";
    let done = false;
    let child;
    try {
      child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      return resolve({ code: -1, stdout: "", stderr: String(e) });
    }
    const timer = setTimeout(() => {
      if (!done) {
        child.kill("SIGKILL");
        stderr += "\n[killed: timeout]";
      }
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      stdout = (stdout + d).slice(-200_000);
    });
    child.stderr.on("data", (d) => {
      stderr = (stderr + d).slice(-60_000);
    });
    child.on("error", (e) => {
      done = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: stderr + String(e) });
    });
    child.on("close", (code) => {
      done = true;
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

export async function resolveBins(): Promise<Bins | null> {
  if (bins !== undefined) return bins;
  const dirs = [
    process.env.FFMPEG_PATH ? path.dirname(process.env.FFMPEG_PATH) : "",
    path.join(process.cwd(), "bin"),
    "/usr/local/bin",
    "/usr/bin",
    "",
  ].filter((d, i, a) => a.indexOf(d) === i);
  const candidates: string[] = [];
  if (process.env.FFMPEG_PATH) candidates.push(process.env.FFMPEG_PATH);
  for (const d of dirs) candidates.push(d ? path.join(d, "ffmpeg") : "ffmpeg");

  for (const ff of candidates) {
    const r = await exec(ff, ["-version"], 8000);
    if (r.code === 0 && /ffmpeg version/i.test(r.stdout)) {
      const probe = ff.includes(path.sep) ? path.join(path.dirname(ff), "ffprobe") : "ffprobe";
      const pr = await exec(probe, ["-version"], 8000);
      bins = {
        ffmpeg: ff,
        ffprobe: pr.code === 0 ? probe : "",
        version: (r.stdout.split("\n")[0] || "").slice(0, 60),
      };
      return bins;
    }
  }
  bins = null;
  return null;
}

export async function ffmpegStatus() {
  const b = await resolveBins();
  return b
    ? { available: true, version: b.version, ffprobe: Boolean(b.ffprobe) }
    : { available: false, version: "", ffprobe: false };
}

export class MediaError extends Error {}

async function ff(args: string[], timeoutMs = 180_000) {
  const b = await resolveBins();
  if (!b) {
    throw new MediaError(
      "FFmpeg is not installed on this server. Install it (or set FFMPEG_PATH) to render video."
    );
  }
  const r = await exec(b.ffmpeg, ["-y", "-hide_banner", "-threads", "1", ...args], timeoutMs);
  if (r.code !== 0) {
    const tail = r.stderr.trim().split("\n").slice(-4).join(" | ");
    throw new MediaError(`FFmpeg failed: ${tail.slice(0, 400)}`);
  }
  return r;
}

export interface ProbeInfo {
  duration: number;
  width: number;
  height: number;
  hasVideo: boolean;
  hasAudio: boolean;
  size: number;
}

export async function probe(file: string): Promise<ProbeInfo> {
  const b = await resolveBins();
  if (!b || !b.ffprobe) throw new MediaError("ffprobe is not available.");
  const r = await exec(
    b.ffprobe,
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
    30_000
  );
  if (r.code !== 0) throw new MediaError("The file could not be read as media.");
  const j = JSON.parse(r.stdout || "{}");
  const v = (j.streams || []).find((s: { codec_type: string }) => s.codec_type === "video");
  const a = (j.streams || []).find((s: { codec_type: string }) => s.codec_type === "audio");
  return {
    duration: Number(j.format?.duration || v?.duration || 0),
    width: Number(v?.width || 0),
    height: Number(v?.height || 0),
    hasVideo: Boolean(v),
    hasAudio: Boolean(a),
    size: Number(j.format?.size || 0),
  };
}

/** Combine a generated video with its narration track and produce a browser-ready MP4. */
export async function muxNarration(videoFile: string, audioFile: string, outFile: string, quality: "standard" | "high" = "high") {
  const args = ["-i", videoFile, "-i", audioFile, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", quality === "high" ? "medium" : "veryfast", "-crf", quality === "high" ? "20" : "25", "-c:a", "aac", "-b:a", quality === "high" ? "192k" : "128k", "-shortest", "-movflags", "+faststart", outFile];
  await ff(args, 240_000);
}

/** Resize/crop a still image to an exact WxH (cover), optionally overlaying a
 *  brand logo in a corner. Used by Brand Studio multi-format export. No provider
 *  cost — a pure local FFmpeg transform. */
export async function exportImageFormat(
  src: string,
  out: string,
  o: { width: number; height: number; logo?: string; position?: "br" | "bl" | "tr" | "tl" }
) {
  const { width: W, height: H, logo, position = "br" } = o;
  const pad = Math.round(W * 0.025);
  const pos: Record<string, string> = {
    br: `W-w-${pad}:H-h-${pad}`,
    bl: `${pad}:H-h-${pad}`,
    tr: `W-w-${pad}:${pad}`,
    tl: `${pad}:${pad}`,
  };
  const args: string[] = ["-i", src];
  if (logo) args.push("-i", logo);
  const cover = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`;
  if (logo) {
    const logoW = Math.round(W * 0.18);
    args.push(
      "-filter_complex",
      `[0:v]${cover}[bg];[1:v]scale=${logoW}:-1[lg];[bg][lg]overlay=${pos[position]}:format=auto,format=rgba`,
    );
  } else {
    args.push("-vf", cover);
  }
  args.push("-frames:v", "1", out);
  await ff(args, 60_000);
}

/* ---------------------------- dimensions ---------------------------- */

/** Output frame size for an aspect ratio at a video quality (480p / 720p / 1080p). */
export function dimsFor(aspect: string, quality?: string): [number, number] {
  const short = quality === "1080p" ? 1080 : quality === "480p" ? 480 : 720;
  if (short !== 720) {
    const long = short === 1080 ? 1920 : 854;
    if (aspect === "9:16") return [short, long];
    if (aspect === "1:1") return [short, short];
    return [long, short];
  }
  switch (aspect) {
    case "9:16":
      return [720, 1280];
    case "1:1":
      return [720, 720];
    default:
      return [1280, 720];
  }
}

/* ---------------------------- demo clip ---------------------------- */

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function hsl(h: number, s: number, l: number) {
  // → 0xRRGGBB
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * c);
  };
  return "0x" + [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

const FONT_CANDIDATES = [
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
  "/usr/share/fonts/liberation/LiberationSans-Bold.ttf",
];
function findFont() {
  for (const f of FONT_CANDIDATES) if (fs.existsSync(f)) return f;
  return "";
}

/** A placeholder clip for demo mode: animated gradient with the scene title. */
export async function makeMockClip(
  out: string,
  o: { duration: number; width: number; height: number; title: string; label: string; seed: string }
) {
  const n = hash(o.seed);
  const h1 = n % 360;
  const c0 = hsl(h1, 70, 22);
  const c1 = hsl((h1 + 50) % 360, 65, 30);
  const c2 = hsl((h1 + 200) % 360, 60, 16);
  const src = `gradients=s=${o.width}x${o.height}:c0=${c0}:c1=${c1}:c2=${c2}:nb_colors=3:speed=0.025:d=${o.duration}:r=24`;

  const font = findFont();
  const common = ["-f", "lavfi", "-i", src, "-t", String(o.duration), "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out];

  if (font) {
    const titleFile = out + ".title.txt";
    const labelFile = out + ".label.txt";
    fs.writeFileSync(titleFile, o.title.slice(0, 60));
    fs.writeFileSync(labelFile, o.label.slice(0, 80));
    const vf =
      `drawtext=fontfile=${font}:textfile=${titleFile}:fontcolor=white:fontsize=${Math.round(o.height / 13)}:x=(w-text_w)/2:y=(h-text_h)/2:box=1:boxcolor=black@0.28:boxborderw=26,` +
      `drawtext=fontfile=${font}:textfile=${labelFile}:fontcolor=white@0.75:fontsize=${Math.round(o.height / 34)}:x=(w-text_w)/2:y=${Math.round(o.height / 18)}`;
    try {
      await ff(["-f", "lavfi", "-i", src, "-vf", vf, ...common.slice(4)]);
      return;
    } catch {
      // fall through to a plain gradient
    } finally {
      fs.rmSync(titleFile, { force: true });
      fs.rmSync(labelFile, { force: true });
    }
  }
  await ff(common);
}

/** An all-black clip — used by the self-test to prove QC rejects bad output. */
export async function makeBlackClip(out: string, o: { duration: number; width: number; height: number }) {
  await ff([
    "-f", "lavfi", "-i", `color=c=black:s=${o.width}x${o.height}:d=${o.duration}:r=24`,
    "-t", String(o.duration), "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", out,
  ]);
}

/* ------------------------------ music ------------------------------ */

const MOODS: Record<string, { notes: number[]; trem: number }> = {
  cinematic: { notes: [146.83, 174.61, 220.0], trem: 0.12 },
  calm: { notes: [220.0, 261.63, 329.63], trem: 0.08 },
  upbeat: { notes: [261.63, 329.63, 392.0], trem: 0.5 },
  dramatic: { notes: [110.0, 164.81, 220.0], trem: 0.18 },
};

/** A soft synthesized pad. Not a real music provider — see compliance notes. */
export async function makeMusic(out: string, o: { duration: number; mood: string }) {
  const m = MOODS[o.mood] || MOODS.cinematic;
  const expr = m.notes
    .map((f, i) => `${(0.16 / (i + 1)).toFixed(3)}*sin(2*PI*${f}*t)`)
    .join("+");
  const env = `(0.7+0.3*sin(2*PI*${m.trem}*t))`;
  const full = `(${expr})*${env}`;
  await ff([
    "-f", "lavfi",
    "-i", `aevalsrc=${full}|${full}:d=${o.duration}:s=44100`,
    "-af", `lowpass=f=1800,afade=t=in:st=0:d=1.2,afade=t=out:st=${Math.max(0, o.duration - 1.8)}:d=1.8`,
    "-c:a", "aac", "-b:a", "96k", out,
  ]);
}

/* --------------------------- download helper --------------------------- */

export async function downloadTo(url: string, file: string, maxBytes = 300 * 1024 * 1024) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new MediaError(`Download failed (${res.status})`);
  const len = Number(res.headers.get("content-length") || 0);
  if (len > maxBytes) throw new MediaError("The generated file is too large.");
  await pipeline(Readable.fromWeb(res.body as never), fs.createWriteStream(file));
  const size = fs.statSync(file).size;
  if (size === 0 || size > maxBytes) {
    fs.rmSync(file, { force: true });
    throw new MediaError("The downloaded file is empty or too large.");
  }
}

/* ------------------------------ QC ------------------------------ */

export interface QcCheck {
  name: string;
  pass: boolean;
  detail: string;
}
export interface QcReport {
  passed: boolean;
  score: number; // 0-100
  checks: QcCheck[];
  at: string;
}

function summarize(checks: QcCheck[], hard: string[]): QcReport {
  const passedCount = checks.filter((c) => c.pass).length;
  const hardFail = checks.some((c) => hard.includes(c.name) && !c.pass);
  return {
    passed: !hardFail,
    score: Math.round((passedCount / checks.length) * 100),
    checks,
    at: new Date().toISOString(),
  };
}

async function blackRatio(file: string, duration: number) {
  const b = await resolveBins();
  if (!b) return 0;
  const r = await exec(
    b.ffmpeg,
    ["-hide_banner", "-threads", "1", "-i", file, "-vf", "blackdetect=d=0.4:pix_th=0.10", "-an", "-f", "null", "-"],
    60_000
  );
  let black = 0;
  for (const m of r.stderr.matchAll(/black_duration:([0-9.]+)/g)) black += Number(m[1]);
  return duration > 0 ? Math.min(1, black / duration) : 0;
}

/** Objective checks on a generated scene clip. */
export async function qcClip(
  file: string,
  expect: { duration: number; width: number; height: number }
): Promise<QcReport> {
  const checks: QcCheck[] = [];
  let info: ProbeInfo | null = null;
  try {
    info = await probe(file);
  } catch (e) {
    checks.push({ name: "decodable", pass: false, detail: (e as Error).message });
    return summarize(checks, ["decodable"]);
  }
  checks.push({ name: "decodable", pass: info.hasVideo, detail: info.hasVideo ? "Video stream found" : "No video stream" });
  checks.push({
    name: "file_size",
    pass: info.size > 10_000,
    detail: `${Math.round(info.size / 1024)} KB`,
  });
  const okDur = info.duration >= expect.duration * 0.7;
  checks.push({
    name: "duration",
    pass: okDur,
    detail: `${info.duration.toFixed(1)}s (wanted ~${expect.duration}s)`,
  });
  const okRes = info.width >= 320 && info.height >= 240;
  checks.push({ name: "resolution", pass: okRes, detail: `${info.width}×${info.height}` });
  const ratio = await blackRatio(file, info.duration);
  checks.push({
    name: "not_black",
    pass: ratio < 0.5,
    detail: `${Math.round(ratio * 100)}% black frames`,
  });
  return summarize(checks, ["decodable", "file_size", "duration", "not_black"]);
}

/** Checks on the finished MP4. */
export async function qcFinal(
  file: string,
  expect: { duration: number; width: number; height: number; audio: boolean }
): Promise<QcReport> {
  const checks: QcCheck[] = [];
  let info: ProbeInfo;
  try {
    info = await probe(file);
  } catch (e) {
    checks.push({ name: "decodable", pass: false, detail: (e as Error).message });
    return summarize(checks, ["decodable"]);
  }
  checks.push({ name: "decodable", pass: info.hasVideo, detail: info.hasVideo ? "Playable MP4" : "No video stream" });
  checks.push({
    name: "duration",
    pass: Math.abs(info.duration - expect.duration) <= Math.max(1.5, expect.duration * 0.08),
    detail: `${info.duration.toFixed(1)}s (timeline ${expect.duration}s)`,
  });
  checks.push({
    name: "resolution",
    pass: info.width === expect.width && info.height === expect.height,
    detail: `${info.width}×${info.height}`,
  });
  checks.push({
    name: "audio",
    pass: expect.audio ? info.hasAudio : true,
    detail: info.hasAudio ? "Audio track present" : expect.audio ? "Audio track missing" : "No audio requested",
  });
  checks.push({ name: "file_size", pass: info.size > 20_000, detail: `${(info.size / 1024 / 1024).toFixed(2)} MB` });
  return summarize(checks, ["decodable", "duration", "file_size"]);
}

/* ---------------------------- assembly ---------------------------- */

export interface AssembleScene {
  file: string; // clip on disk
  duration: number; // seconds on the timeline
  caption: string;
}

function srtTime(t: number) {
  const ms = Math.round((t % 1) * 1000);
  const s = Math.floor(t) % 60;
  const m = Math.floor(t / 60) % 60;
  const h = Math.floor(t / 3600);
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
}

export function buildSrt(scenes: AssembleScene[]) {
  let t = 0;
  const out: string[] = [];
  scenes.forEach((s, i) => {
    if (s.caption.trim()) {
      out.push(String(out.length / 4 + 1), `${srtTime(t + 0.2)} --> ${srtTime(t + s.duration - 0.2)}`, s.caption.trim(), "");
    }
    t += s.duration;
    void i;
  });
  return out.join("\n");
}

/** Lay each narration clip on its scene's slot and join them into one track. */
export async function buildNarrationTrack(
  files: string[],
  durations: number[],
  out: string
) {
  const args: string[] = [];
  files.forEach((f) => args.push("-i", f));
  const parts = files.map(
    (_, i) => `[${i}:a]aresample=44100,apad=whole_dur=${durations[i]},atrim=0:${durations[i]},asetpts=N/SR/TB[a${i}]`
  );
  const chain = files.map((_, i) => `[a${i}]`).join("");
  const complex = `${parts.join(";")};${chain}concat=n=${files.length}:v=0:a=1[out]`;
  await ff([...args, "-filter_complex", complex, "-map", "[out]", "-c:a", "aac", "-b:a", "128k", out]);
}

export interface AssembleResult {
  duration: number;
  captions: "burned" | "srt_only" | "none";
  hasAudio: boolean;
}

/** Normalize every clip, join them on one timeline, add the music bed and
 *  (optionally) the narration track and burned-in captions. */
export async function assemble(o: {
  scenes: AssembleScene[];
  workDir: string;
  out: string;
  width: number;
  height: number;
  musicFile?: string;
  voiceFile?: string;
  burnCaptions: boolean;
  srtFile: string;
  /** Output frame rate (24 or 30). */
  fps?: number;
  onStep?: (step: string) => Promise<void> | void;
}): Promise<AssembleResult> {
  const FPS = o.fps === 30 ? 30 : 24;
  const { width: W, height: H } = o;
  const total = o.scenes.reduce((s, x) => s + x.duration, 0);
  const norm: string[] = [];

  for (let i = 0; i < o.scenes.length; i++) {
    const s = o.scenes[i];
    await o.onStep?.(`Preparing scene ${i + 1}/${o.scenes.length}`);
    const n = path.join(o.workDir, `norm_${i}.mp4`);
    const fo = Math.max(0, s.duration - 0.25);
    await ff([
      "-i", s.file,
      "-vf",
      `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,fps=${FPS},tpad=stop_mode=clone:stop_duration=${s.duration},fade=t=in:st=0:d=0.25,fade=t=out:st=${fo}:d=0.25,format=yuv420p`,
      "-t", String(s.duration), "-an",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", n,
    ]);
    norm.push(n);
  }

  await o.onStep?.("Joining scenes");
  const list = path.join(o.workDir, "concat.txt");
  fs.writeFileSync(list, norm.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"));
  const joined = path.join(o.workDir, "joined.mp4");
  await ff(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", joined]);

  const srt = buildSrt(o.scenes);
  const hasCaptions = srt.trim().length > 0;
  if (hasCaptions) fs.writeFileSync(o.srtFile, srt);

  const audioInputs: string[] = [];
  const filters: string[] = [];
  const mixLabels: string[] = [];
  let idx = 1;
  if (o.musicFile) {
    audioInputs.push("-i", o.musicFile);
    filters.push(`[${idx}:a]volume=${o.voiceFile ? "0.18" : "0.4"},afade=t=out:st=${Math.max(0, total - 1.5)}:d=1.5[m]`);
    mixLabels.push("[m]");
    idx++;
  }
  if (o.voiceFile) {
    audioInputs.push("-i", o.voiceFile);
    filters.push(`[${idx}:a]volume=1.0[v]`);
    mixLabels.push("[v]");
    idx++;
  }
  let aFilter = "";
  if (mixLabels.length === 1) aFilter = `${filters.join(";")};${mixLabels[0]}anull[aout]`;
  else if (mixLabels.length > 1) aFilter = `${filters.join(";")};${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=longest:normalize=0[aout]`;

  const encode = async (burn: boolean) => {
    const vf = burn
      ? `[0:v]subtitles=filename='${o.srtFile}':force_style='FontSize=18,PrimaryColour=&H00FFFFFF&,OutlineColour=&H80000000&,BorderStyle=3,Alignment=2,MarginV=34'[vout]`
      : "[0:v]null[vout]";
    const complex = [vf, aFilter].filter(Boolean).join(";");
    const args = ["-i", joined, ...audioInputs, "-filter_complex", complex, "-map", "[vout]"];
    if (aFilter) args.push("-map", "[aout]", "-c:a", "aac", "-b:a", "128k");
    args.push("-t", String(total), "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", o.out);
    await ff(args, 300_000);
  };

  await o.onStep?.("Mixing audio and encoding");
  let captions: AssembleResult["captions"] = hasCaptions ? "srt_only" : "none";
  if (hasCaptions && o.burnCaptions) {
    try {
      await encode(true);
      captions = "burned";
    } catch {
      await encode(false); // caption burn-in unsupported on this FFmpeg — ship the .srt instead
    }
  } else {
    await encode(false);
  }

  for (const n of norm) fs.rmSync(n, { force: true });
  fs.rmSync(joined, { force: true });
  fs.rmSync(list, { force: true });
  return { duration: total, captions, hasAudio: mixLabels.length > 0 };
}
