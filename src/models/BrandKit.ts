import mongoose, { Schema, model, models, type InferSchemaType } from "mongoose";

/** One brand kit per user: identity, colours, fonts and a logo asset.
 *  Applied across Product, Video and Ad studios for a consistent look. */
const brandKitSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    name: { type: String, default: "" },
    tagline: { type: String, default: "" },
    category: { type: String, default: "" },
    voice: { type: String, default: "Premium & Trustworthy" },
    logoAssetId: { type: Schema.Types.ObjectId, ref: "Asset", default: null },
    colors: {
      type: [{ _id: false, hex: String, role: String }],
      default: [
        { hex: "#8b5cf6", role: "Primary" },
        { hex: "#f472b6", role: "Secondary" },
        { hex: "#fde2e8", role: "Accent" },
        { hex: "#0b1120", role: "Background" },
        { hex: "#ffffff", role: "Text" },
      ],
    },
    fonts: {
      type: [{ _id: false, name: String, role: String }],
      default: [
        { name: "Sora", role: "Heading" },
        { name: "Inter", role: "Body" },
      ],
    },
  },
  { timestamps: true }
);

export type BrandKitDoc = InferSchemaType<typeof brandKitSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const BrandKit = models.BrandKit || model("BrandKit", brandKitSchema);
