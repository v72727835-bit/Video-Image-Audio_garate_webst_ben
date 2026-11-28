import { getKey } from "./keys";

// Kept for older imports — all key lookups go through keys.ts.
export function getLeonardoKey(): Promise<string> {
  return getKey("LEONARDO_API_KEY");
}
