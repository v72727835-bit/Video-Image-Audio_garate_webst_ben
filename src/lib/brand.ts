import { connectDB } from "./db";
import { BrandKit, type BrandKitDoc } from "@/models/BrandKit";
import { Asset } from "@/models/Asset";

/** Get (creating if needed) the caller's single brand kit. */
export async function getBrandKit(userId: string): Promise<BrandKitDoc> {
  await connectDB();
  let kit = await BrandKit.findOne({ user: userId });
  if (!kit) kit = await BrandKit.create({ user: userId });
  return kit;
}

export async function saveBrandKit(userId: string, patch: Record<string, unknown>) {
  await connectDB();
  const set: Record<string, unknown> = {};
  for (const k of ["name", "tagline", "category", "voice"]) {
    if (typeof patch[k] === "string") set[k] = (patch[k] as string).slice(0, 200);
  }
  if (Array.isArray(patch.colors)) {
    set.colors = (patch.colors as { hex?: string; role?: string }[])
      .slice(0, 8)
      .filter((c) => typeof c.hex === "string" && /^#[0-9a-fA-F]{3,8}$/.test(c.hex))
      .map((c) => ({ hex: c.hex, role: String(c.role || "").slice(0, 40) }));
  }
  if (Array.isArray(patch.fonts)) {
    set.fonts = (patch.fonts as { name?: string; role?: string }[])
      .slice(0, 6)
      .filter((f) => typeof f.name === "string" && f.name.trim())
      .map((f) => ({ name: String(f.name).slice(0, 60), role: String(f.role || "").slice(0, 40) }));
  }
  if (typeof patch.logoAssetId === "string" && /^[a-f0-9]{24}$/i.test(patch.logoAssetId)) {
    // only accept a logo the caller owns
    const owned = await Asset.exists({ _id: patch.logoAssetId, user: userId });
    if (owned) set.logoAssetId = patch.logoAssetId;
  } else if (patch.logoAssetId === null) {
    set.logoAssetId = null;
  }
  await BrandKit.updateOne({ user: userId }, { $set: set }, { upsert: true });
  return getBrandKit(userId);
}

export async function serializeBrandKit(kit: BrandKitDoc) {
  let logoUrl = "";
  if (kit.logoAssetId) {
    const logo = await Asset.findOne({ _id: kit.logoAssetId, user: kit.user }).select("_id");
    if (logo) logoUrl = `/api/assets/${logo._id}/file`;
  }
  return {
    name: kit.name,
    tagline: kit.tagline,
    category: kit.category,
    voice: kit.voice,
    logoAssetId: kit.logoAssetId ? String(kit.logoAssetId) : null,
    logoUrl,
    colors: kit.colors,
    fonts: kit.fonts,
  };
}
