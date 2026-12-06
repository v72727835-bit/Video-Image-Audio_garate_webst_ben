import {
  LayoutDashboard,
  LayoutPanelTop,
  Package,
  UserSquare2,
  Users,
  Palette,
  Megaphone,
  Rocket,
  Database,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  external?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

// Matches the v2.1 studio sidebar exactly.
export const navGroups: NavGroup[] = [
  {
    label: "",
    items: [
      { label: "Home / Workspace", href: "/dashboard", icon: LayoutDashboard },
      { label: "AI Video Studio", href: "/dashboard/projects", icon: LayoutPanelTop },
      { label: "AI Image & Product Studio", href: "/dashboard/product", icon: Package },
      { label: "AI Actor Studio", href: "/dashboard/actor", icon: UserSquare2 },
      { label: "AI Clone Studio", href: "/dashboard/clone", icon: Users },
      { label: "Brand Studio", href: "/dashboard/brand", icon: Palette },
      { label: "Ad Campaign Studio", href: "/dashboard/ads", icon: Megaphone },
      { label: "Marketing Autopilot", href: "/dashboard/autopilot", icon: Rocket, badge: "Coming Soon" },
    ],
  },
  {
    label: "divider",
    items: [
      { label: "Finance & Credits", href: "/dashboard/billing", icon: Database },
      { label: "Admin Command Center", href: "/admin", icon: ShieldCheck, external: true },
    ],
  },
];

export const navItems: NavItem[] = navGroups.flatMap((g) => g.items);
