export interface QcCheck {
  name: string;
  pass: boolean;
  detail: string;
}
export interface Qc {
  passed: boolean;
  score: number;
  checks: QcCheck[];
}
export interface SceneVersion {
  version: number;
  model: string;
  mock: boolean;
  qcScore: number;
  clipUrl: string;
  active: boolean;
  createdAt: string;
}
export interface Scene {
  sid: string;
  index: number;
  title: string;
  narration: string;
  prompt: string;
  camera: string;
  duration: number;
  status: "pending" | "generating" | "done" | "failed";
  version: number;
  error: string;
  model: string;
  mock: boolean;
  qc: Qc | null;
  creditsUsed: number;
  clipUrl: string | null;
  versions: SceneVersion[];
}
export interface FinalVideo {
  version: number;
  url: string;
  srtUrl: string | null;
  duration: number;
  size: number;
  captions: string;
  hasAudio: boolean;
  mock: boolean;
  qc: Qc | null;
  builtAt: string;
  history: { version: number; url: string; builtAt: string }[];
}
export interface ProjectView {
  id: string;
  title: string;
  brief: string;
  tone: "cinematic" | "calm" | "upbeat" | "dramatic";
  aspectRatio: "16:9" | "9:16" | "1:1";
  music: boolean;
  captions: boolean;
  voice: boolean;
  status: "draft" | "rendering" | "assembling" | "ready" | "failed";
  step: string;
  error: string;
  script: string;
  scenes: Scene[];
  final: FinalVideo | null;
  publish: { status: "none" | "requested" | "approved" | "rejected"; note: string; shareUrl: string | null };
  updatedAt: string;
}
export interface Estimate {
  perScene: { index: number; seconds: number; credits: number }[];
  scenes: number;
  music: number;
  voice: number;
  total: number;
  threshold: number;
  requiresConfirm: boolean;
  models: { video: string; music: string; voice: string };
  demo: boolean;
  balance: number;
}
