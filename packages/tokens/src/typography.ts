export const fontFamilies = {
  display: "'Bricolage Grotesque', 'Inter Tight', system-ui, sans-serif",
  body: "'Inter Tight', system-ui, sans-serif",
  /** Reserved for join codes only — the one place monospace is earned. */
  code: "'IBM Plex Mono', ui-monospace, 'SFMono-Regular', monospace",
} as const;

export const fontWeights = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const;

/** Dense, information-first scale for the teacher/workshop side. */
export const workshopTypeScale = {
  xs: "0.75rem",
  sm: "0.8125rem",
  base: "0.875rem",
  md: "1rem",
  lg: "1.25rem",
  xl: "1.5rem",
  xxl: "2rem",
} as const;

/**
 * The student/stage side is a different animal: one thing at a time, huge
 * type. Question text scales hard from phone to projector — the projector
 * is a real constraint, not an afterthought.
 */
export const stageTypeScale = {
  question: {
    mobile: "1.75rem",
    tablet: "2.25rem",
    desktop: "2.5rem",
    projector: "4.5rem",
  },
  body: {
    mobile: "1rem",
    desktop: "1.125rem",
  },
  timerReadout: "1.5rem",
  joinCode: "3rem",
  joinCodeProjector: "6rem",
} as const;
