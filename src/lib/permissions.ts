// Granular permission keys a sub-admin can be granted.
// A "super" admin implicitly has all of them.
export const PERMISSIONS = [
  { key: "users", label: "Users", desc: "View, edit, suspend and delete users" },
  { key: "content", label: "Content", desc: "Review and remove any creation" },
  { key: "plans", label: "Plans & credits", desc: "Manage subscription tiers and packs" },
  { key: "payments", label: "Payments", desc: "View subscriptions and transactions" },
  { key: "finance", label: "Finance", desc: "Credit ledger, economics, reconciliation and reason-coded refunds" },
  { key: "pages", label: "Pages (CMS)", desc: "Edit public website pages" },
  { key: "ops", label: "Operations", desc: "Models & kill switch, job and credit ledgers, agents, system health, compliance" },
  { key: "apikeys", label: "API keys", desc: "Add and rotate provider API keys" },
  { key: "activity", label: "Activity log", desc: "View the audit trail" },
  { key: "settings", label: "Settings", desc: "Change platform-wide settings" },
  { key: "admins", label: "Admins", desc: "Create and manage other admins" },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const ALL_PERMISSIONS: PermissionKey[] = PERMISSIONS.map((p) => p.key);
