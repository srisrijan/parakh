/** Shared spacing scale (rem). Teacher screens use tight rhythm from this scale; student screens use generous steps from the same scale. */
export const space = {
  0: "0",
  1: "0.25rem",
  2: "0.5rem",
  3: "0.75rem",
  4: "1rem",
  5: "1.25rem",
  6: "1.5rem",
  8: "2rem",
  10: "2.5rem",
  12: "3rem",
  16: "4rem",
  20: "5rem",
  24: "6rem",
} as const;

export const radii = {
  sm: "4px",
  md: "8px",
  lg: "12px",
  xl: "16px",
  full: "9999px",
} as const;

export const borderWidths = {
  thin: "1px",
  thick: "2px",
} as const;

export const shadows = {
  none: "none",
  /** Reserved for floating/overlay elements (popovers, dialogs) — regions are separated by borders, not shadows. */
  overlay: "0 8px 24px rgba(15, 23, 36, 0.18)",
  overlayDark: "0 8px 24px rgba(0, 0, 0, 0.45)",
} as const;
