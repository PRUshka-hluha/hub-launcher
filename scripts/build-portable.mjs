import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { buildEnv } from "./msvc-env.mjs";

const root = process.cwd();
const env = buildEnv();

function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit" });
  if (result.status !== 0) {
    console.error(
      `\nСборка остановлена: ${command} ${args.join(" ")} (код ${result.status})`,
    );
    process.exit(result.status ?? 1);
  }
}

console.log("→ Проверка типов и сборка интерфейса");
run(process.execPath, [
  path.join(root, "node_modules", "typescript", "bin", "tsc"),
  "--noEmit",
]);
run(process.execPath, [
  path.join(root, "node_modules", "vite", "bin", "vite.js"),
  "build",
]);

console.log("→ Сборка Rust (release)");
const cargo = path.join(
  process.env.USERPROFILE ?? "",
  ".cargo",
  "bin",
  "cargo.exe",
);
const cargoCommand = existsSync(cargo) ? cargo : "cargo";
run(
  cargoCommand,
  ["build", "--release", "--features", "custom-protocol"],
  path.join(root, "src-tauri"),
);

const source = path.join(root, "src-tauri", "target", "release", "hub.exe");
const outDir = path.join(root, "release");
const destination = path.join(outDir, "Hub.exe");

if (!existsSync(source)) {
  console.error(`\nНе найден собранный exe: ${source}`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
copyFileSync(source, destination);

const mb = (statSync(destination).size / (1024 * 1024)).toFixed(1);
console.log(`\nГотово: ${destination} (${mb} MB)`);
