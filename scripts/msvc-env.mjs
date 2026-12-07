import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const pf86 =
  process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
const pf = process.env.ProgramFiles ?? "C:\\Program Files";

function pathKey(env) {
  return Object.keys(env).find((key) => key.toLowerCase() === "path") ?? "Path";
}

function findInstallations() {
  const found = [];
  const vswhere = path.join(pf86, "Microsoft Visual Studio", "Installer", "vswhere.exe");

  if (existsSync(vswhere)) {
    const result = spawnSync(
      vswhere,
      [
        "-latest",
        "-products",
        "*",
        "-requires",
        "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
        "-property",
        "installationPath",
      ],
      { encoding: "utf8" },
    );
    const dir = result.stdout?.trim();
    if (dir) found.push(dir);
  }

  for (const base of [pf86, pf]) {
    for (const year of ["2022", "2019"]) {
      for (const edition of ["BuildTools", "Community", "Professional", "Enterprise"]) {
        found.push(path.join(base, "Microsoft Visual Studio", year, edition));
      }
    }
  }

  return [...new Set(found)];
}

function findBuildTools() {
  for (const install of findInstallations()) {
    const vc = path.join(install, "VC", "Tools", "MSVC");
    if (!existsSync(vc)) continue;

    const versions = readdirSync(vc).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );

    for (const version of versions.reverse()) {
      const bin = path.join(vc, version, "bin", "Hostx64", "x64");
      if (existsSync(path.join(bin, "link.exe"))) {
        return { version, root: path.join(vc, version), bin };
      }
    }
  }
  return null;
}

function findSdk() {
  const kits = path.join(pf86, "Windows Kits", "10");
  const libRoot = path.join(kits, "Lib");
  if (!existsSync(libRoot)) return null;

  const versions = readdirSync(libRoot).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );

  for (const version of versions.reverse()) {
    const include = path.join(kits, "Include", version);
    const lib = path.join(libRoot, version);
    if (
      existsSync(path.join(include, "um")) &&
      existsSync(path.join(lib, "ucrt", "x64")) &&
      existsSync(path.join(lib, "um", "x64"))
    ) {
      return { version, bin: path.join(kits, "bin", version, "x64"), include, lib };
    }
  }
  return null;
}

/**
 * Возвращает окружение с прописанными путями MSVC и Windows SDK.
 * Нужно потому, что в PATH может оказаться чужой link.exe (например, из MSYS2),
 * и тогда cargo линкует не тем линковщиком.
 */
export function buildEnv() {
  const env = { ...process.env };
  const msvc = findBuildTools();
  const sdk = findSdk();

  if (!msvc || !sdk) {
    console.warn(
      "[msvc] Visual Studio Build Tools или Windows SDK не найдены — использую текущее окружение.",
    );
    return env;
  }

  const key = pathKey(env);
  const cargoBin = path.join(process.env.USERPROFILE ?? "", ".cargo", "bin");

  env[key] = [
    msvc.bin,
    sdk.bin,
    cargoBin,
    env[key] ?? "",
  ]
    .filter(Boolean)
    .join(";");

  env.INCLUDE = [
    path.join(msvc.root, "include"),
    path.join(sdk.include, "ucrt"),
    path.join(sdk.include, "shared"),
    path.join(sdk.include, "um"),
    env.INCLUDE ?? "",
  ]
    .filter(Boolean)
    .join(";");

  env.LIB = [
    path.join(msvc.root, "lib", "x64"),
    path.join(sdk.lib, "ucrt", "x64"),
    path.join(sdk.lib, "um", "x64"),
    env.LIB ?? "",
  ]
    .filter(Boolean)
    .join(";");

  env.CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER = path.join(msvc.bin, "link.exe");

  console.log(
    `[msvc] MSVC ${msvc.version} + Windows SDK ${sdk.version}`,
  );

  return env;
}
