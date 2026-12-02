import {
  LayoutDashboard,
  Clapperboard,
  ImageIcon,
  AudioLines,
  LayoutPanelTop,
  GalleryVerticalEnd,
  Users,
  FolderOpen,
  Palette,
  ChartNoAxesColumn,
  CreditCard,
  Settings,
  Package,
  UserSquare2,
  Megaphone,
  Rocket,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const navGroups: NavGroup[] = [
  {
    label: "Studios",
    items: [
      { label: "Home / Workspace", href: "/dashboard", icon: LayoutDashboard },
      { label: "AI Video Studio", href: "/dashboard/projects", icon: LayoutPanelTop },
      { label: "Image & Product", href: "/dashboard/product", icon: Package, badge: "New" },
      { label: "AI Actor Studio", href: "/dashboard/actor", icon: UserSquare2, badge: "New" },
      { label: "AI Clone Studio", href: "/dashboard/clone", icon: Users, badge: "New" },
      { label: "Brand Studio", href: "/dashboard/brand", icon: Palette },
      { label: "Ad Campaign", href: "/dashboard/ads", icon: Megaphone, badge: "New" },
      { label: "Marketing Autopilot", href: "/dashboard/autopilot", icon: Rocket, badge: "Soon" },
    ],
  },
  {
    label: "Quick tools",
    items: [
      { label: "Text to Video", href: "/dashboard/video", icon: Clapperboard },
      { label: "Text to Image", href: "/dashboard/image", icon: ImageIcon },
      { label: "Voice & Music", href: "/dashboard/audio", icon: AudioLines },
    ],
  },
  {
    label: "Library",
    items: [
      { label: "My Creations", href: "/dashboard/gallery", icon: GalleryVerticalEnd },
      { label: "Assets", href: "/dashboard/assets", icon: FolderOpen },
      { label: "Analytics", href: "/dashboard/insights", icon: ChartNoAxesColumn, badge: "Pro" },
    ],
  },
  {
    label: "Account",
    items: [
      { label: "Finance & Credits", href: "/dashboard/billing", icon: CreditCard },
      { label: "Settings", href: "/dashboard/settings", icon: Settings },
    ],
  },
];

// flat list (used for quick lookups)
export const navItems: NavItem[] = navGroups.flatMap((g) => g.items);
