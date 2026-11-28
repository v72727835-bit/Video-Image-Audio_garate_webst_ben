import { connectDB } from "./db";
import { ActivityLog } from "@/models/ActivityLog";

export interface FieldChange {
  field: string;
  old: unknown;
  new: unknown;
}

export async function logActivity(
  actor: string,
  action: string,
  target = "",
  meta?: Record<string, unknown>,
  reason = ""
) {
  try {
    await connectDB();
    await ActivityLog.create({ actor, action, target, meta, reason });
  } catch {
    // never let logging break the main action
  }
}
