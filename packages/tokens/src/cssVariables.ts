import type { SemanticColorTokens } from "./colors";

function toKebabCase(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

/** Flattens a semantic color theme into `--parakh-*` CSS custom properties. */
export function themeToCssVariables(theme: SemanticColorTokens): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(theme)) {
    vars[`--parakh-${toKebabCase(key)}`] = value;
  }
  return vars;
}

export function cssVariablesToString(vars: Record<string, string>): string {
  return Object.entries(vars)
    .map(([key, value]) => `  ${key}: ${value};`)
    .join("\n");
}
