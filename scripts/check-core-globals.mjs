// Build plan §3: packages/core has zero platform globals so Phase 6 can reuse it.
import { walk, scan, report } from './lib.mjs';
const files = walk('packages/core/src', ['.ts', '.tsx']);
report('packages/core is platform-free', scan(files, [
  /\bwindow\./, /\bdocument\./, /\blocalStorage\b/, /\bsessionStorage\b/, /\bindexedDB\b/,
  /from ['"]next\//, /from ['"]react-native/, /from ['"]react['"]/,
]));
