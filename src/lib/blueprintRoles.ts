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

export async function loadBlueprintRoles(): Promise<BlueprintRole[]> {
  await connectDB();
  const c = await AppConfig.findOne({ key: "BLUEPRINT_ROLES" });
  if (!c?.value) return [];
  try {
    return JSON.parse(c.value);
  } catch {
    return [];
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
