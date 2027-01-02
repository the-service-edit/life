// Runs the STRONG (Ironlog) engine's own test suites against the copy in src/strong.
// Bundles each suite with esbuild, then runs it in Node. sql.js and jsdom stay external so their loaders work.
import { execSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
const root = process.cwd(), out = path.join(root, 'tests', 'strong', '.build');
mkdirSync(out, { recursive: true });
const suites = process.argv.slice(2).length ? process.argv.slice(2) : ['data-layer.test.ts', 'migration.test.ts', 'cloud.test.ts', 'fresh.test.ts'];
let failed = false;
for (const suite of suites) {
  const outfile = path.join(out, suite.replace(/\.tsx?$/, '.cjs'));
  console.log(`\n━━━ ${suite} ━━━`);
  try {
    execSync(`npx esbuild "${path.join(root, 'tests', 'strong', suite)}" --bundle --platform=node --jsx=automatic --loader:.css=empty --loader:.wasm=file --loader:.png=empty --external:sql.js --external:jsdom --external:zxing-wasm --external:zxing-wasm/* --define:import.meta.env.VITE_SUPABASE_URL=\\"\\" --define:import.meta.env.VITE_SUPABASE_ANON_KEY=\\"\\" --define:import.meta.env.VITE_CRM_URL=\\"\\" --outfile="${outfile}"`, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
    execSync(`node "${outfile}"`, { cwd: root, stdio: 'inherit' });
  } catch { failed = true; }
}
rmSync(out, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
