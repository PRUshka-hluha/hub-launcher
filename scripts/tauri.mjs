import { spawnSync } from "node:child_process";
import path from "node:path";
import { buildEnv } from "./msvc-env.mjs";

const args = process.argv.slice(2);
const env = buildEnv();
const cli = path.join(
  process.cwd(),
  "node_modules",
  "@tauri-apps",
  "cli",
  "tauri.js",
);

const result = spawnSync(process.execPath, [cli, ...args], {
  stdio: "inherit",
  env,
});

process.exit(result.status ?? 1);
