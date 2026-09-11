/**
 * Base palette. Named values, not semantic roles — semantic roles (bg,
 * text, accent...) are derived per-theme below so a color can mean
 * something different in light vs dark without renaming call sites.
 */
export const palette = {
  ink: "#0F1724",
  graphite: "#33415C",
  paper: "#F5F6F8",
  teal: "#12695F",
  tealBright: "#22A093",
  amber: "#E9A13B",
  amberBright: "#F0B25E",
  crimson: "#C13A3A",
  crimsonBright: "#E1614F",
  white: "#FFFFFF",
} as const;

/**
 * Answer-option identities: hue + letter + shape so the system survives
 * color-blindness and a washed-out projector. Order is fixed (a/b/c/d).
 */
export const optionIdentities = [
  { key: "a", hue: "#2A6FDB", letter: "A", shape: "circle" },
  { key: "b", hue: "#C13A3A", letter: "B", shape: "triangle" },
  { key: "c", hue: "#1B8A5A", letter: "C", shape: "square" },
  { key: "d", hue: "#B9791A", letter: "D", shape: "diamond" },
] as const;

export type SemanticColorTokens = {
  bgCanvas: string;
  bgSurface: string;
  bgSubtle: string;
  bgOverlay: string;
  borderDefault: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnAccent: string;
  accent: string;
  accentHover: string;
  live: string;
  destructive: string;
  success: string;
  /** The student/stage side reads at arm's length or across a room. */
  stageBg: string;
  stageText: string;
  stageSubtle: string;
};

export const lightTheme: SemanticColorTokens = {
  bgCanvas: palette.paper,
  bgSurface: palette.white,
  bgSubtle: "#EBEDF1",
  bgOverlay: "rgba(15, 23, 36, 0.55)",
  borderDefault: "#D7DBE3",
  borderStrong: "#B7BEC9",
  textPrimary: palette.ink,
  textSecondary: palette.graphite,
  textMuted: "#6B7686",
  textOnAccent: palette.white,
  accent: palette.teal,
  accentHover: "#0D5049",
  live: palette.amber,
  destructive: palette.crimson,
  success: "#1B8A5A",
  stageBg: palette.ink,
  stageText: palette.paper,
  stageSubtle: "#8A93A6",
};

export const darkTheme: SemanticColorTokens = {
  bgCanvas: "#0B121C",
  bgSurface: "#131C29",
  bgSubtle: "#1B2637",
  bgOverlay: "rgba(5, 8, 13, 0.65)",
  borderDefault: "#2A374A",
  borderStrong: "#3C4A60",
  textPrimary: "#F5F6F8",
  textSecondary: "#B7C0CE",
  textMuted: "#7E8AA0",
  textOnAccent: "#04120F",
  accent: palette.tealBright,
  accentHover: "#2FBBAC",
  live: palette.amberBright,
  destructive: palette.crimsonBright,
  success: "#2FAE78",
  stageBg: "#05080D",
  stageText: "#F5F6F8",
  stageSubtle: "#5D6779",
};
