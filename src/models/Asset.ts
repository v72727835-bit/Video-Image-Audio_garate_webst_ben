import mongoose, { Schema, model, models, type InferSchemaType } from "mongoose";

/** An uploaded media asset: product photo, logo, background, reference image.
 *  Carries rights / consent metadata per the v2.1 governance requirements, and
 *  caches the Leonardo init-image id so we upload to the provider only once. */
const assetSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: {
      type: String,
      enum: ["product", "logo", "background", "reference", "image"],
      default: "image",
      index: true,
    },
    name: { type: String, default: "" },
    file: { type: String, required: true }, // on-disk filename under assets/<userId>/
    ext: { type: String, enum: ["png", "jpg", "jpeg", "webp"], required: true },
    mime: { type: String, default: "" },
    width: { type: Number, default: 0 },
    height: { type: Number, default: 0 },
    bytes: { type: Number, default: 0 },

    // Rights & provenance (v2.1 §8: record source, license, commercial rights, consent)
    rights: {
      source: { type: String, default: "owned" }, // owned | licensed | stock | ai-generated
      license: { type: String, default: "" },
      commercialUse: { type: Boolean, default: true },
      consent: { type: Boolean, default: false }, // for a real person's likeness
      territory: { type: String, default: "" },
      expiry: { type: Date, default: null },
      note: { type: String, default: "" },
    },

    // Provider cache: Leonardo init-image id (so references are uploaded once)
    leonardoInitId: { type: String, default: "" },
  },
  { timestamps: true }
);

export type AssetDoc = InferSchemaType<typeof assetSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const Asset = models.Asset || model("Asset", assetSchema);
