#!/usr/bin/env node
// Cross-platform wrapper around apps/rag/.venv so the package.json scripts work
// on Windows (PowerShell/cmd) as well as macOS/Linux.
//
//   node scripts/venv.mjs setup        create .venv (Python >= 3.12), install the lockfile, copy .env
//   node scripts/venv.mjs run <args>   run the venv's python with <args>
//
// Set PYTHON=<path or command> to choose the interpreter used to create the venv.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const isWin = process.platform === "win32";
const venvPython = isWin ? join(root, ".venv", "Scripts", "python.exe") : join(root, ".venv", "bin", "python");
const MIN = [3, 12];

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: "inherit" });
  if (r.error) throw r.error;
  return r.status ?? 1;
}

function version(cmd, args) {
  const r = spawnSync(cmd, [...args, "-c", "import sys; print(sys.version_info[0], sys.version_info[1])"], { encoding: "utf8" });
  if (r.status !== 0 || !r.stdout) return null;
  return r.stdout.trim().split(" ").map(Number);
}

function findPython() {
  // Prefer 3.12 (what the lockfile is tested on), then any >= 3.12.
  const candidates = process.env.PYTHON
    ? [[process.env.PYTHON, []]]
    : isWin
      ? [["py", ["-3.12"]], ["py", ["-3"]], ["python", []]]
      : [["python3.12", []], ["python3", []], ["python", []]];
  for (const [cmd, args] of candidates) {
    const v = version(cmd, args);
    if (v && (v[0] > MIN[0] || (v[0] === MIN[0] && v[1] >= MIN[1]))) return [cmd, args, v];
  }
  return null;
}

function setup() {
  if (!existsSync(venvPython)) {
    const found = findPython();
    if (!found) {
      console.error(`No Python >= ${MIN.join(".")} found. Install it, or set PYTHON=<path>.`);
      return 1;
    }
    const [cmd, args, v] = found;
    console.log(`Creating .venv with Python ${v.join(".")} (${[cmd, ...args].join(" ")})`);
    const code = run(cmd, [...args, "-m", "venv", ".venv"]);
    if (code !== 0) return code;
  }
  const code = run(venvPython, ["-m", "pip", "install", "-r", "requirements.lock.txt"]);
  if (code !== 0) return code;
  const env = join(root, ".env");
  if (!existsSync(env)) {
    copyFileSync(join(root, ".env.example"), env);
    console.log("Created apps/rag/.env from .env.example: fill in DATABASE_URL, SUPABASE_SECRET_KEY and OPENROUTER_API_KEY.");
  }
  return 0;
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === "setup") {
  process.exit(setup());
} else if (mode === "run") {
  if (!existsSync(venvPython)) {
    console.error("apps/rag/.venv missing: run `pnpm --filter @parakh/rag run setup`");
    process.exit(1);
  }
  process.exit(run(venvPython, rest));
} else {
  console.error("usage: node scripts/venv.mjs setup | run <python args>");
  process.exit(2);
}
