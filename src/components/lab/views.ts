import { ScatterChart, ListOrdered, Lightbulb, Hexagon, ArrowLeftRight, TrendingUp, LayoutGrid, LucideIcon } from "lucide-react";

export type LabViewId = "explore" | "rankings" | "insights" | "compare" | "replace" | "stepup" | "boards";

export interface LabView {
  id: LabViewId;
  label: string;
  description: string;
  icon: LucideIcon;
  /** Only finished views are shown in the tab bar */
  ready: boolean;
}

export const LAB_VIEWS: LabView[] = [
  { id: "explore", label: "Explore", description: "Plot any metric against any other and spot who stands out.", icon: ScatterChart, ready: false },
  { id: "rankings", label: "Rankings", description: "Heat table of percentiles vs position. Sort by any column.", icon: ListOrdered, ready: false },
  { id: "insights", label: "Insights", description: "One-click questions: wonderkids, hidden gems, free next window…", icon: Lightbulb, ready: false },
  { id: "compare", label: "Compare", description: "Up to 4 players side by side on a radar and metric by metric.", icon: Hexagon, ready: true },
  { id: "replace", label: "Replace", description: "Find like-for-like replacements for a player.", icon: ArrowLeftRight, ready: false },
  { id: "stepup", label: "Step-up", description: "Will a player succeed at a new club or league?", icon: TrendingUp, ready: false },
  { id: "boards", label: "My boards", description: "Saved views with their filters and display options.", icon: LayoutGrid, ready: false },
];
