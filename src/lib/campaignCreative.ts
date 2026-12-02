/** Rule-based ad-creative generator (no LLM): turns a campaign brief into
 *  hooks, a short video script, CTAs and ad-copy variations. Deterministic and
 *  free, consistent with the rest of the planner. Editable afterwards. */

export interface CampaignBrief {
  product: string;
  category: string;
  goal: string;
  audience: { location?: string; ageMin?: number; ageMax?: number; interests?: string[] };
}

const GOAL_CTA: Record<string, string[]> = {
  sales: ["Shop now", "Buy today", "Get yours", "Order now"],
  awareness: ["Discover more", "Meet {p}", "See why", "Learn more"],
  leads: ["Sign up free", "Get a quote", "Join the list", "Book a demo"],
  installs: ["Install now", "Get the app", "Download free", "Try the app"],
  traffic: ["Visit now", "Explore more", "See the range", "Browse now"],
  engagement: ["Follow along", "Join in", "Tell us more", "Tag a friend"],
};

const HOOK_TEMPLATES = [
  "Stop scrolling — {p} is about to change your {cat} game.",
  "The {cat} secret people keep asking us about: {p}.",
  "Tried everything for {cat}? You haven't tried {p}.",
  "{p}: results you can actually see.",
  "Why {aud} are switching to {p}.",
  "Three reasons {p} is worth it.",
];

const SCRIPT_BEATS = [
  "0–3s · Hook: open on the problem, bold on-screen text.",
  "3–8s · Introduce {p} and what makes it different.",
  "8–18s · Show it in use — the key benefit, before/after feel.",
  "18–25s · Proof: a quick result, rating or testimonial line.",
  "25–30s · Call to action: {cta}, with the logo and offer.",
];

const COPY_TEMPLATES = [
  "{p} — {benefit}. {cta}.",
  "Meet {p}: {benefit} for {aud}. {cta}.",
  "{benefit}? {p} makes it simple. {cta}.",
];

const BENEFITS: Record<string, string> = {
  skincare: "visibly healthier skin",
  cosmetics: "a flawless finish that lasts",
  fashion: "looks that turn heads",
  food: "taste you'll come back for",
  tech: "power that keeps up with you",
  fitness: "results you can feel",
};

function fill(t: string, v: Record<string, string>) {
  return t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "").replace(/\s+/g, " ").trim();
}

export function generateCreative(brief: CampaignBrief) {
  const p = brief.product.trim() || "your product";
  const cat = brief.category.trim() || "everyday";
  const catKey = cat.toLowerCase().split(/\s|&/)[0];
  const aud =
    brief.audience.interests?.length
      ? `${brief.audience.interests[0].toLowerCase()} lovers`
      : brief.audience.location
      ? `people in ${brief.audience.location}`
      : "smart shoppers";
  const benefit = BENEFITS[catKey] || `better ${cat}`;
  const ctas = (GOAL_CTA[brief.goal] || GOAL_CTA.sales).map((c) => fill(c, { p }));
  const vars = { p, cat, aud, benefit, cta: ctas[0] };

  return {
    hooks: HOOK_TEMPLATES.map((t) => fill(t, vars)),
    scripts: [SCRIPT_BEATS.map((b) => fill(b, vars)).join("\n")],
    ctas,
    adCopy: COPY_TEMPLATES.map((t) => fill(t, vars)),
  };
}
