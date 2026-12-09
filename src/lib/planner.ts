// Turns a creative brief into an editable script + storyboard.
//
// This is a rule-based planner (no LLM call): it splits the brief into story
// beats, assigns a shot type and camera move to each, and writes the visual
// prompt and narration line. Everything it produces is editable by the user
// before a single credit is spent.

export type Tone = "cinematic" | "calm" | "upbeat" | "dramatic";

export interface PlannedScene {
  title: string;
  narration: string;
  prompt: string;
  camera: string;
  duration: number;
}

export interface PlanResult {
  title: string;
  scenes: PlannedScene[];
}

interface Beat {
  key: string;
  title: string;
  shot: string;
  camera: string;
  line: (s: string) => string;
}

const BEATS: Record<string, Beat> = {
  opening: {
    key: "opening",
    title: "Opening",
    shot: "wide establishing shot",
    camera: "slow push-in",
    line: (s) => `It starts with ${s}.`,
  },
  introduce: {
    key: "introduce",
    title: "Introduction",
    shot: "medium shot introducing the subject",
    camera: "gentle dolly",
    line: (s) => `Here is ${s}, in focus.`,
  },
  detail: {
    key: "detail",
    title: "Detail",
    shot: "close-up on a telling detail",
    camera: "static close-up with shallow depth of field",
    line: (s) => `Look closer at ${s}.`,
  },
  movement: {
    key: "movement",
    title: "Movement",
    shot: "tracking shot with motion",
    camera: "smooth tracking",
    line: (s) => `Then things begin to move around ${s}.`,
  },
  turn: {
    key: "turn",
    title: "The turn",
    shot: "dynamic low-angle shot",
    camera: "low angle, slight orbit",
    line: (s) => `And the moment changes for ${s}.`,
  },
  reveal: {
    key: "reveal",
    title: "The reveal",
    shot: "hero shot, the full picture",
    camera: "slow pull-back reveal",
    line: (s) => `This is what ${s} was always about.`,
  },
  closing: {
    key: "closing",
    title: "Closing",
    shot: "calm closing wide shot",
    camera: "slow pull-out, fade",
    line: (s) => `${cap(s)} — remembered.`,
  },
};

const ORDER: Record<number, string[]> = {
  3: ["opening", "reveal", "closing"],
  4: ["opening", "detail", "reveal", "closing"],
  5: ["opening", "introduce", "movement", "reveal", "closing"],
  6: ["opening", "introduce", "detail", "movement", "reveal", "closing"],
  7: ["opening", "introduce", "detail", "movement", "turn", "reveal", "closing"],
  8: ["opening", "introduce", "detail", "movement", "turn", "reveal", "closing", "closing"],
};

// Body beats cycled to build storyboards longer than 8 scenes. The structure
// stays coherent: one opening, a reveal + closing at the end, and the middle
// filled by rotating through these development beats.
const BODY_BEATS = ["introduce", "detail", "movement", "turn"];

// Build a beat order for any scene count. Small counts use the hand-authored
// ORDER tables; larger counts (long multi-scene videos) cycle the body beats.
function orderFor(count: number): string[] {
  if (ORDER[count]) return ORDER[count];
  if (count < 3) return ["opening", "reveal", "closing"].slice(0, count);
  const body: string[] = [];
  for (let i = 0; i < count - 3; i++) body.push(BODY_BEATS[i % BODY_BEATS.length]);
  return ["opening", ...body, "reveal", "closing"];
}

const TONE_WORDS: Record<Tone, string> = {
  cinematic: "cinematic lighting, shallow depth of field, anamorphic, film grain",
  calm: "soft natural light, gentle, serene, muted colors",
  upbeat: "bright vibrant colors, energetic, crisp, playful",
  dramatic: "high contrast, moody, dramatic shadows, deep colors",
};

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function clean(s: string) {
  return s.replace(/\s+/g, " ").replace(/^[\s"'“”-]+|[\s"'“”]+$/g, "");
}

function subjectOf(brief: string) {
  const first = clean(brief.split(/[.!?\n]/)[0] || brief);
  const words = first.split(" ").filter(Boolean);
  const short = words.slice(0, 12).join(" ");
  return short.charAt(0).toLowerCase() + short.slice(1);
}

function titleOf(brief: string) {
  const words = clean(brief.split(/[.!?\n]/)[0] || brief).split(" ").slice(0, 6);
  return cap(words.join(" ")) || "Untitled project";
}

export function planProject(
  brief: string,
  opts: { tone?: Tone; sceneCount?: number; sceneSeconds?: number } = {}
): PlanResult {
  const tone = opts.tone || "cinematic";
  // Up to 480 scenes supports target lengths from ~15s to a full hour when
  // assembled at ~7.5s/scene. Each scene is still one real AI clip.
  const count = Math.min(480, Math.max(3, Math.round(opts.sceneCount || 5)));
  const secs = Math.min(10, Math.max(3, Math.round(opts.sceneSeconds || 4)));
  const order = orderFor(count);
  const subject = subjectOf(brief);

  // If the brief already reads as several sentences, each one seeds a scene.
  const sentences = brief
    .split(/(?<=[.!?])\s+|\n+/)
    .map(clean)
    .filter((s) => s.length > 2);

  const scenes: PlannedScene[] = order.map((key, i) => {
    const beat = BEATS[key];
    // Each sentence seeds one scene; once the sentences run out, the remaining
    // beats are written from the subject instead of repeating earlier lines.
    const fromBrief = sentences.length >= 2 && i < sentences.length;
    const seed = fromBrief ? sentences[i] : subject;
    const narration = fromBrief ? seed.replace(/[.!?]+$/, "") + "." : beat.line(subject);
    return {
      title: `${i + 1}. ${beat.title}`,
      narration,
      prompt: `${beat.shot}, ${seed.replace(/[.!?]+$/, "")}, ${TONE_WORDS[tone]}`,
      camera: beat.camera,
      duration: secs,
    };
  });

  return { title: titleOf(brief), scenes };
}

/** Human-readable script, always derived from the scenes so it never drifts. */
export function buildScript(
  scenes: { title: string; narration: string; prompt: string; camera: string; duration: number }[]
) {
  return scenes
    .map(
      (s, i) =>
        `SCENE ${i + 1} — ${s.title.replace(/^\d+\.\s*/, "")} (${s.duration}s)\n` +
        `Narration: ${s.narration}\n` +
        `Visual: ${s.prompt}\n` +
        `Camera: ${s.camera}`
    )
    .join("\n\n");
}

/**
 * Turn a user-written script into scenes. Paragraphs (blank-line separated)
 * become scenes; a single long paragraph is split into sentence groups sized
 * to roughly `sceneSeconds` of narration (~2.5 spoken words per second).
 */
export function planFromScript(
  script: string,
  opts: { tone?: Tone; sceneSeconds?: number; title?: string } = {}
): PlanResult {
  const tone = opts.tone || "cinematic";
  const target = Math.min(10, Math.max(4, Math.round(opts.sceneSeconds || 6)));
  const text = script.replace(/\r/g, "").trim();
  let chunks = text.split(/\n\s*\n+/).map(clean).filter((s) => s.length > 1);
  if (chunks.length < 2) {
    const sentences = text.split(/(?<=[.!?।])\s+|\n+/).map(clean).filter((s) => s.length > 1);
    const maxWords = Math.round(target * 2.5);
    chunks = [];
    let cur = "";
    for (const s of sentences) {
      const next = cur ? `${cur} ${s}` : s;
      if (cur && next.split(" ").length > maxWords) {
        chunks.push(cur);
        cur = s;
      } else cur = next;
    }
    if (cur) chunks.push(cur);
  }
  chunks = chunks.slice(0, 480);
  const order = orderFor(Math.max(chunks.length, 1));
  const scenes: PlannedScene[] = chunks.map((c, i) => {
    const beat = BEATS[order[i] || "introduce"];
    const words = c.split(" ").length;
    const duration = Math.min(10, Math.max(4, Math.ceil(words / 2.5)));
    return {
      title: `${i + 1}. ${beat.title}`,
      narration: c,
      prompt: `${beat.shot}, ${c.replace(/[.!?।]+$/, "").slice(0, 300)}, ${TONE_WORDS[tone]}`,
      camera: beat.camera,
      duration,
    };
  });
  return { title: opts.title || titleOf(text), scenes };
}
