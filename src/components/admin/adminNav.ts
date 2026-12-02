import {
  Lock,
  LayoutDashboard,
  Users,
  GalleryVerticalEnd,
  IndianRupee,
  FileText,
  ShieldCheck,
  KeyRound,
  ScrollText,
  CreditCard,
  Settings,
  Cpu,
  ListChecks,
  BookOpenCheck,
  Bot,
  BadgeCheck,
  HeartPulse,
  ClipboardCheck,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import type { PermissionKey } from "@/lib/permissions";

export interface AdminNavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  perm?: PermissionKey;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

export const adminGroups: AdminNavGroup[] = [
  {
    label: "Overview",
    items: [{ label: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard }],
  },
  {
    label: "People & content",
    items: [
      { label: "Users", href: "/admin/users", icon: Users, perm: "users" },
      { label: "Content", href: "/admin/content", icon: GalleryVerticalEnd, perm: "content" },
      { label: "Approvals", href: "/admin/approvals", icon: BadgeCheck, perm: "content" },
      { label: "Pages", href: "/admin/pages", icon: FileText, perm: "pages" },
    ],
  },
  {
    label: "Money",
    items: [
      { label: "Payments", href: "/admin/payments", icon: IndianRupee, perm: "payments" },
      { label: "Economics", href: "/admin/economics", icon: TrendingUp, perm: "ops" },
      { label: "Plans", href: "/admin/plans", icon: CreditCard, perm: "plans" },
    ],
  },
  {
    label: "Operations",
    items: [
      { label: "Models & kill switch", href: "/admin/models", icon: Cpu, perm: "ops" },
      { label: "Job ledger", href: "/admin/jobs", icon: ListChecks, perm: "ops" },
      { label: "Credit ledger", href: "/admin/ledger", icon: BookOpenCheck, perm: "ops" },
      { label: "Agents", href: "/admin/agents", icon: Bot, perm: "ops" },
      { label: "System health", href: "/admin/system", icon: HeartPulse, perm: "ops" },
      { label: "Compliance", href: "/admin/compliance", icon: ClipboardCheck, perm: "ops" },
    ],
  },
  {
    label: "Platform",
    items: [
      { label: "Admins", href: "/admin/admins", icon: ShieldCheck, perm: "admins" },
      { label: "API Keys", href: "/admin/apikeys", icon: KeyRound, perm: "apikeys" },
      { label: "Activity", href: "/admin/activity", icon: ScrollText, perm: "activity" },
      { label: "Security (2FA)", href: "/admin/security", icon: Lock },
      { label: "Settings", href: "/admin/settings", icon: Settings, perm: "settings" },
    ],
  },
];

export const adminNav: AdminNavItem[] = adminGroups.flatMap((g) => g.items);
