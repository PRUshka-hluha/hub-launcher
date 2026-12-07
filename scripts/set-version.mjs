import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const raw = process.argv[2] ?? "";
const version = raw.trim().replace(/^v/i, "");

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`Некорректная версия: "${raw}". Ожидается vX.Y.Z`);
  process.exit(1);
}

const root = process.cwd();

const packagePath = path.join(root, "package.json");
const packageJson = JSON.parse(readFileSync(packagePath, "utf8"));
packageJson.version = version;
writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`, "utf8");

const cargoPath = path.join(root, "src-tauri", "Cargo.toml");
const cargo = readFileSync(cargoPath, "utf8").replace(
  /^version = "[^"]+"/m,
  `version = "${version}"`,
);
writeFileSync(cargoPath, cargo, "utf8");

const tauriPath = path.join(root, "src-tauri", "tauri.conf.json");
const tauri = JSON.parse(readFileSync(tauriPath, "utf8"));
tauri.version = version;
writeFileSync(tauriPath, `${JSON.stringify(tauri, null, 2)}\n`, "utf8");

console.log(`Версия обновлена: ${version}`);
