import fs from "fs";
import mongoose from "mongoose";
import { connectDB } from "./db";
import { Asset, type AssetDoc } from "@/models/Asset";
import { assetFile, fileSize } from "./storage";
import { inspectImage, MAX_ASSET_BYTES } from "./images";
import { uploadInitImage } from "./leonardo";
import { JobError } from "./jobs";

export interface RightsInput {
  source?: string;
  license?: string;
  commercialUse?: boolean;
  consent?: boolean;
  territory?: string;
  note?: string;
}

/** Store an uploaded image for a user and return the created Asset. */
export async function createAsset(
  userId: string,
  bytes: Buffer,
  opts: { kind?: string; name?: string; rights?: RightsInput } = {}
): Promise<AssetDoc> {
  if (bytes.length > MAX_ASSET_BYTES) {
    throw new JobError(`Image is too large (max ${Math.round(MAX_ASSET_BYTES / 1024 / 1024)} MB).`, 400, "too_large");
  }
  const info = inspectImage(bytes);
  if (!info) {
    throw new JobError("Only PNG, JPG or WebP images are supported.", 400, "bad_format");
  }
  await connectDB();
  const id = new mongoose.Types.ObjectId();
  const fname = `${id}.${info.ext}`;
  fs.writeFileSync(assetFile(userId, fname), bytes);

  return Asset.create({
    _id: id,
    user: userId,
    kind: opts.kind || "image",
    name: opts.name || "",
    file: fname,
    ext: info.ext,
    mime: info.mime,
    width: info.width,
    height: info.height,
    bytes: bytes.length,
    rights: {
      source: opts.rights?.source || "owned",
      license: opts.rights?.license || "",
      commercialUse: opts.rights?.commercialUse ?? true,
      consent: opts.rights?.consent ?? false,
      territory: opts.rights?.territory || "",
      note: opts.rights?.note || "",
    },
  });
}

export async function listAssets(userId: string, kind?: string) {
  await connectDB();
  const q: Record<string, unknown> = { user: userId };
  if (kind && kind !== "all") q.kind = kind;
  return Asset.find(q).sort({ createdAt: -1 }).limit(200);
}

/** Fetch an asset the caller owns, or throw a 404 (isolation). */
export async function getOwnedAsset(userId: string, assetId: string): Promise<AssetDoc> {
  await connectDB();
  if (!/^[a-f0-9]{24}$/i.test(assetId)) throw new JobError("Not found", 404, "not_found");
  const a = await Asset.findOne({ _id: assetId, user: userId });
  if (!a) throw new JobError("Not found", 404, "not_found");
  return a;
}

export async function deleteAsset(userId: string, assetId: string) {
  const a = await getOwnedAsset(userId, assetId);
  try {
    fs.rmSync(assetFile(userId, a.file), { force: true });
  } catch {
    /* file may already be gone */
  }
  await Asset.deleteOne({ _id: a._id });
}

/** Ensure the asset is uploaded to Leonardo and return its init-image id,
 *  caching it on the asset so we never upload the same bytes twice. */
export async function leonardoRefId(asset: AssetDoc, apiKey: string): Promise<string> {
  if (asset.leonardoInitId) return asset.leonardoInitId;
  const bytes = fs.readFileSync(assetFile(String(asset.user), asset.file));
  const ext = asset.ext === "jpeg" ? "jpg" : asset.ext;
  const id = await uploadInitImage(apiKey, bytes, ext as "png" | "jpg" | "webp");
  await Asset.updateOne({ _id: asset._id }, { $set: { leonardoInitId: id } });
  return id;
}

export function serializeAsset(a: AssetDoc) {
  const x = a as AssetDoc & { createdAt?: Date };
  return {
    id: String(a._id),
    kind: a.kind,
    name: a.name,
    url: `/api/assets/${a._id}/file`,
    ext: a.ext,
    width: a.width,
    height: a.height,
    bytes: a.bytes,
    rights: a.rights,
    createdAt: x.createdAt?.toISOString(),
  };
}

export function fileExists(userId: string, file: string) {
  return fileSize(assetFile(userId, file)) > 0;
}
