import {
  Bookmark,
  Bus,
  Calculator,
  Compass,
  Flame,
  History,
  LayoutDashboard,
  MessageSquare,
  Settings,
  ShieldCheck,
  User,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  section: "core" | "safety" | "account";
  protectedRoute?: boolean;
}

export const APP_NAV_ITEMS: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, section: "core" },
  { to: "/arrive", label: "ARRIVE", icon: Compass, section: "core" },
  { to: "/ride", label: "RIDE", icon: Bus, section: "core" },
  { to: "/fare-checker", label: "Fare Checker", icon: Calculator, section: "core" },
  { to: "/talk", label: "TALK", icon: MessageSquare, section: "core" },
  { to: "/parent-tracking", label: "Parent Buddy", icon: ShieldCheck, section: "safety" },
  { to: "/heatmap", label: "Overcharge Map", icon: Flame, section: "safety" },
  {
    to: "/saved-places",
    label: "Saved Places",
    icon: Bookmark,
    section: "account",
    protectedRoute: true,
  },
  {
    to: "/trip-history",
    label: "Trip History",
    icon: History,
    section: "account",
    protectedRoute: true,
  },
  {
    to: "/profile",
    label: "Profile",
    icon: User,
    section: "account",
    protectedRoute: true,
  },
  {
    to: "/settings",
    label: "Settings",
    icon: Settings,
    section: "account",
    protectedRoute: true,
  },
];

export const MOBILE_PRIMARY_TABS: NavItem[] = [
  APP_NAV_ITEMS[0], // Dashboard
  APP_NAV_ITEMS[1], // ARRIVE
  APP_NAV_ITEMS[2], // RIDE
  APP_NAV_ITEMS[4], // TALK
];
