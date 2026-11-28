/* eslint-disable @typescript-eslint/no-explicit-any */
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { CreditLedger } from "@/models/CreditLedger";
import { GenerationJob } from "@/models/GenerationJob";
import { Payment } from "@/models/Payment";
import { ActivityLog } from "@/models/ActivityLog";
import { ProviderModel } from "@/models/ProviderModel";
import { AppConfig } from "@/models/AppConfig";
import { getAdminSession, can } from "@/lib/adminAuth";
import { logActivity } from "@/lib/activity";

// Billing & ledger backup as a downloadable JSON file. Secrets (password
// hashes, API keys) are deliberately NOT included. This is an application-level
// export; a server-level database backup should still run on the host.
export async function GET() {
  const session = await getAdminSession();
  if (!can(session, "ops")) return new Response("Forbidden", { status: 403 });
  await connectDB();

  const [users, ledger, jobs, payments, audit, models, settings] = await Promise.all([
    User.find().select("-passwordHash").lean(),
    CreditLedger.find().sort({ createdAt: 1 }).lean(),
    GenerationJob.find().sort({ createdAt: 1 }).lean(),
    Payment.find().sort({ createdAt: 1 }).lean(),
    ActivityLog.find().sort({ createdAt: 1 }).lean(),
    ProviderModel.find().lean(),
    AppConfig.find({ key: { $regex: /^SETTING_/ } }).lean(),
  ]);

  const body = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      exportedBy: session!.email,
      counts: { users: users.length, ledger: ledger.length, jobs: jobs.length, payments: payments.length, audit: audit.length },
      users, ledger, jobs, payments, audit, models, settings,
    } as any,
    null,
    2
  );
  await logActivity(session!.email, "backup.export", `${ledger.length} ledger rows`);

  return new Response(body, {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="aivideocreat-backup-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
