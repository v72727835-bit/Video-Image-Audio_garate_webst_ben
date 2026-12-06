import {
  LayoutDashboard,
  LayoutPanelTop,
  Package,
  UserSquare2,
  Users,
  Palette,
  Megaphone,
  Rocket,
  Clapperboard,
  ImageIcon,
  AudioLines,
  GalleryVerticalEnd,
  Smile,
  ListVideo,
  FolderOpen,
  ChartNoAxesColumn,
  Database,
  Settings,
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

// Studios on top match the v2.1 mockup sidebar. Every other page in the app is
// kept accessible below, grouped — nothing is removed.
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
    label: "Quick Tools",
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
      { label: "Characters", href: "/dashboard/characters", icon: Smile },
      { label: "Storyboard", href: "/dashboard/storyboard", icon: ListVideo },
      { label: "Asset Library", href: "/dashboard/assets", icon: FolderOpen },
      { label: "Analytics", href: "/dashboard/insights", icon: ChartNoAxesColumn, badge: "Pro" },
    ],
  },
  {
    label: "Account",
    items: [
      { label: "Finance & Credits", href: "/dashboard/billing", icon: Database },
      { label: "Settings", href: "/dashboard/settings", icon: Settings },
      { label: "Admin Command Center", href: "/admin", icon: ShieldCheck, external: true },
    ],
  },
];

export const navItems: NavItem[] = navGroups.flatMap((g) => g.items);
