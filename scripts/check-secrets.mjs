// Build plan §4: a service-role key anywhere in the web app compromises every exam.
import { walk, scan, report } from './lib.mjs';
const files = walk('apps/web');
report('no SERVICE_ROLE under apps/web', scan(files, [/SERVICE_ROLE/i, /service_role_key/i], {
  allow: (f) => f.endsWith('.md'),
}));
