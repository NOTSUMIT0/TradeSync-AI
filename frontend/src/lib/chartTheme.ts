export const CHART = {
  neutral: "#a1a1aa",
  neutralStrong: "#d4d4d8",
  neutralMuted: "#71717a",
  axis: "#71717a",
  axisStrong: "#a1a1aa",
  grid: "rgba(148,163,184,0.06)",
  cursor: "rgba(255,255,255,0.03)",
  cursorStroke: "rgba(255,255,255,0.08)",
  success: "#4ade80",
  warning: "#fbbf24",
  critical: "#f87171",
} as const;

export const CATEGORY_COLORS = [
  "#d4d4d8",
  "#a1a1aa",
  "#71717a",
  "#c4c4cc",
  "#8b8b94",
  "#52525b",
];

export const RISK_COLORS: Record<string, string> = {
  critical: "#ef4444",
  high: "#f87171",
  medium: "#fbbf24",
  low: "#4ade80",
};
