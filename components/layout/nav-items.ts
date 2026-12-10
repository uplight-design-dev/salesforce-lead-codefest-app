import {
  BarChart3,
  Bot,
  Funnel,
  LayoutDashboard,
  Leaf,
  Network,
  Settings,
  Users,
  UsersRound,
} from "lucide-react";

export const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/leads", label: "Leads", icon: Users },
  { href: "/pipeline", label: "Pipeline", icon: Funnel },
  { href: "/insights", label: "Insights", icon: Network },
  { href: "/team", label: "Team", icon: UsersRound },
  { href: "/alignment", label: "Alignment", icon: BarChart3 },
  { href: "/copilot", label: "AI Copilot", icon: Bot },
  { href: "/sustainability", label: "Sustainability", icon: Leaf },
  { href: "/settings", label: "Settings", icon: Settings },
];
