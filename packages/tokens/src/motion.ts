/**
 * Motion is spent in exactly three places: live response bars filling,
 * leaderboard rank changes, and the between-question transition in live
 * mode. Everything else is instant or a fast state change.
 */
export const durations = {
  instant: 0,
  fast: 120,
  responseBar: 420,
  rankChange: 600,
  interstitial: 500,
} as const;

export const easings = {
  standard: [0.2, 0, 0, 1],
  emphasized: [0.3, 0, 0.1, 1],
} as const;

export const zIndex = {
  base: 0,
  raised: 10,
  sticky: 20,
  overlay: 30,
  modal: 40,
  toast: 50,
} as const;
