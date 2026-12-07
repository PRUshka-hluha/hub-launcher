import { open } from "@tauri-apps/plugin-dialog";
import { isTauri } from "./env";

export async function pickAppFile(): Promise<string | null> {
  if (!isTauri) {
    const p = window.prompt(
      "Путь к приложению (демо-режим)",
      "C:\\Windows\\notepad.exe",
    );
    return p?.trim() ? p.trim() : null;
  }
  const result = await open({
    multiple: false,
    directory: false,
    title: "Выберите приложение",
    filters: [
      {
        name: "Приложения",
        extensions: ["exe", "lnk", "url", "bat", "cmd"],
      },
    ],
  });
  return typeof result === "string" ? result : null;
}

export async function pickFolder(): Promise<string | null> {
  if (!isTauri) {
    const p = window.prompt("Путь к папке (демо-режим)", "X:\\hub");
    return p?.trim() ? p.trim() : null;
  }
  const result = await open({
    multiple: false,
    directory: true,
    title: "Выберите папку",
  });
  return typeof result === "string" ? result : null;
}
