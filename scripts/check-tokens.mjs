// Phase 0 checklist: colours come from tokens only; banned fonts never ship.
import { walk, scan, report } from './lib.mjs';
const files = [
  ...walk('apps/web/src', ['.ts', '.tsx', '.css']),
  ...walk('packages/ui/src', ['.ts', '.tsx', '.css']),
];
const colours = scan(files, [/#[0-9a-fA-F]{3,8}\b(?![-\w])/, /oklch\(/, /rgba?\(/, /hsla?\(/], {
  allow: (f) => f.endsWith('globals.css') || f.endsWith('layout.tsx'),
});
const fonts = scan(files, [/\bInter\b/, /Space Grotesk/i, /Instrument Serif/i]);
report('no hard-coded colours outside globals.css', colours);
report('no banned fonts', fonts);
