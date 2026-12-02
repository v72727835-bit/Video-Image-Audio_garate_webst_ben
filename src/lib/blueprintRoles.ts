import { connectDB } from "./db";
import { AppConfig } from "@/models/AppConfig";
import { AGENT_ROLES, type RoleStatus } from "./agents";

export interface BlueprintRole {
  name: string;
  group: "production" | "growth";
  mapsTo?: string; // registry role key this role is combined into
}

export interface MappedRole extends BlueprintRole {
  status: RoleStatus;
  service: string;
  note: string;
  matchedKey: string | null;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Lines: `Name | production|growth | optional_registry_key`, or a JSON array. */
export function parseBlueprintRoles(text: string): BlueprintRole[] {
  const t = text.trim();
  if (!t) return [];
  if (t.startsWith("[")) {
    const arr = JSON.parse(t);
    return arr
      .map((r: { name?: string; group?: string; mapsTo?: string }) => ({
        name: String(r.name || "").trim(),
        group: r.group === "growth" ? "growth" : "production",
        mapsTo: r.mapsTo ? String(r.mapsTo).trim() : undefined,
      }))
      .filter((r: BlueprintRole) => r.name);
  }
  return t
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, group, mapsTo] = line.split("|").map((x) => x.trim());
      return {
        name,
        group: /growth/i.test(group || "") ? "growth" : "production",
        mapsTo: mapsTo || undefined,
      } as BlueprintRole;
    })
    .filter((r) => r.name);
}

/** The official v2.1 blueprint list, built in so the mapping is ready without a
 *  manual import: 25 specialist roles + Master Brain (production) and 15 growth
 *  roles reserved for the Marketing Autopilot phase. */
export const OFFICIAL_BLUEPRINT_ROLES: BlueprintRole[] = [
  { name: "Master Brain", group: "production", mapsTo: "master_brain" },
  { name: "Prompt Intelligence", group: "production", mapsTo: "prompt_engineer" },
  { name: "Research Intelligence", group: "production" },
  { name: "Creative Director", group: "production", mapsTo: "brief_analyst" },
  { name: "Script Writer", group: "production", mapsTo: "script_writer" },
  { name: "Storyboard Intelligence", group: "production", mapsTo: "storyboard_planner" },
  { name: "Image Generation", group: "production", mapsTo: "image_generator" },
  { name: "Character Intelligence", group: "production", mapsTo: "character_intelligence" },
  { name: "Product Intelligence", group: "production", mapsTo: "product_intelligence" },
  { name: "Visual Direction", group: "production", mapsTo: "prompt_engineer" },
  { name: "Camera Intelligence", group: "production", mapsTo: "shot_designer" },
  { name: "Motion Intelligence", group: "production" },
  { name: "Video Generation Router", group: "production", mapsTo: "model_router" },
  { name: "Voice & Avatar", group: "production", mapsTo: "voice_avatar" },
  { name: "Audio Intelligence", group: "production", mapsTo: "music_composer" },
  { name: "Lip-Sync Intelligence", group: "production", mapsTo: "lipsync_intelligence" },
  { name: "Editing Intelligence", group: "production", mapsTo: "video_assembler" },
  { name: "VFX Intelligence", group: "production" },
  { name: "Colour Intelligence", group: "production" },
  { name: "Subtitle & Localization", group: "production", mapsTo: "subtitle_editor" },
  { name: "Render & Export", group: "production", mapsTo: "delivery_exporter" },
  { name: "Quality Intelligence", group: "production", mapsTo: "quality_inspector" },
  { name: "Cost Intelligence", group: "production", mapsTo: "cost_estimator" },
  { name: "Memory & Learning", group: "production", mapsTo: "memory_learning" },
  { name: "Publishing Intelligence", group: "production", mapsTo: "publishing_intelligence" },
  { name: "Analytics Intelligence", group: "production", mapsTo: "analytics_intelligence" },
  // Growth roles — Marketing Autopilot phase (deferred by design)
  { name: "Growth Director", group: "growth" },
  { name: "Market Research", group: "growth" },
  { name: "Competitor Analyst", group: "growth" },
  { name: "Customer Intelligence", group: "growth" },
  { name: "Brand Strategist", group: "growth" },
  { name: "Content Strategist", group: "growth" },
  { name: "Growth Script Writer", group: "growth" },
  { name: "Creative Generator", group: "growth" },
  { name: "Social Media Manager", group: "growth" },
  { name: "SEO Intelligence", group: "growth" },
  { name: "Advertising Manager", group: "growth" },
  { name: "Lead Generation", group: "growth" },
  { name: "Sales Intelligence", group: "growth" },
  { name: "Growth Analytics", group: "growth" },
  { name: "Optimization Brain", group: "growth" },
];

export async function loadBlueprintRoles(): Promise<BlueprintRole[]> {
  await connectDB();
  const c = await AppConfig.findOne({ key: "BLUEPRINT_ROLES" });
  if (!c?.value) return OFFICIAL_BLUEPRINT_ROLES; // built-in default until an admin overrides
  try {
    const parsed = JSON.parse(c.value);
    return Array.isArray(parsed) && parsed.length ? parsed : OFFICIAL_BLUEPRINT_ROLES;
  } catch {
    return OFFICIAL_BLUEPRINT_ROLES;
  }
}

export async function saveBlueprintRoles(roles: BlueprintRole[]) {
  await connectDB();
  await AppConfig.findOneAndUpdate(
    { key: "BLUEPRINT_ROLES" },
    { key: "BLUEPRINT_ROLES", value: JSON.stringify(roles), label: "Blueprint agent roles" },
    { upsert: true, new: true }
  );
}

export function mapBlueprintRoles(roles: BlueprintRole[]): MappedRole[] {
  return roles.map((r) => {
    const byKey = r.mapsTo ? AGENT_ROLES.find((a) => a.key === r.mapsTo) : undefined;
    const byName = AGENT_ROLES.find((a) => norm(a.name) === norm(r.name) || a.key === norm(r.name));
    const hit = byKey || byName;
    return {
      ...r,
      status: hit ? hit.status : "not_implemented",
      service: hit?.service || "",
      note: hit ? hit.note : "No matching service in the codebase.",
      matchedKey: hit?.key || null,
    };
  });
}

export function blueprintSummary(mapped: MappedRole[]) {
  const total = mapped.length;
  const count = (s: RoleStatus) => mapped.filter((m) => m.status === s).length;
  return {
    total,
    production: mapped.filter((m) => m.group === "production").length,
    growth: mapped.filter((m) => m.group === "growth").length,
    operational: count("operational"),
    shared: count("shared"),
    partial: count("partial"),
    notImplemented: count("not_implemented"),
  };
}
