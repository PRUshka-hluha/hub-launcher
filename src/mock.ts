import type {
  AppConfigInfo,
  Entry,
  Group,
  LaunchResult,
  PathInfo,
  ProcStat,
  SearchHit,
  Status,
  StorageFile,
  StorageFolder,
  StorageInfo,
  Store,
  Subject,
  Task,
  Template,
  UpdateInfo,
  YandexStatus,
} from "./types";
import { isTauri } from "./env";

const STORAGE_KEY = "hub-demo-store-v1";

type ExitPayload = { id: string; code: number | null };
type ExitListener = (payload: ExitPayload) => void;

const listeners = new Set<ExitListener>();
const running = new Map<string, ReturnType<typeof setTimeout>>();
const startedAt = new Map<string, number>();

function iso(daysAgo = 0, hoursAgo = 0): string {
  return new Date(Date.now() - daysAgo * 864e5 - hoursAgo * 36e5).toISOString();
}

function seed(): Store {
  return {
    statuses: [
      { id: "idea", name: "Идея", color: "#8b909a" },
      { id: "active", name: "В работе", color: "#6c8cff" },
      { id: "paused", name: "На паузе", color: "#f5b544" },
      { id: "done", name: "Готово", color: "#37d67a" },
      { id: "archive", name: "Архив", color: "#6b7280" },
    ],
    groups: [
      { id: "group-work", name: "Работа", color: "#6c8cff" },
      { id: "group-tools", name: "Инструменты", color: "#37d67a" },
      { id: "group-games", name: "Игры", color: "#f5b544" },
    ],
    subjects: [
      {
        id: "subject-isit",
        name: "ИСиТ",
        color: "#6c8cff",
        folder: "Документы",
        description: "Информационные системы и технологии",
        examAt: "2026-12-20",
        notes: "Конспект и практические в папке «Документы».",
        createdAt: iso(30),
      },
    ],
    templates: [
      {
        id: "tpl-web",
        name: "Веб-проект",
        kind: "app",
        description: "Dev-сервер, браузер и папка проекта",
        tags: ["web", "dev"],
        statusId: "active",
        groupId: "group-work",
      },
      {
        id: "tpl-game",
        name: "Игровой прототип",
        kind: "app",
        description: "Движок и папка с проектом",
        tags: ["игры", "прототип"],
        statusId: "idea",
        groupId: "group-games",
      },
    ],
    entries: [
      {
        id: "demo-vscode",
        kind: "app",
        name: "Visual Studio Code",
        path: "C:\\Users\\kotee\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe",
        args: "",
        workingDir: "X:\\hub",
        description: "Основной редактор для кода и заметок",
        tags: ["редактор", "ежедневно"],
        statusId: "active",
        groupId: "group-tools",
        favorite: true,
        runAsAdmin: false,
        notes: "Профиль для Rust и TypeScript. Тема — тёмная.",
        createdAt: iso(21),
        updatedAt: iso(0, 2),
        runCount: 148,
        lastRunAt: iso(0, 2),
      },
      {
        id: "demo-folder",
        kind: "folder",
        name: "Папка проектов",
        path: "X:\\hub",
        args: "",
        workingDir: "",
        description: "Здесь живут все проекты и эксперименты",
        tags: ["рабочая папка"],
        statusId: "active",
        groupId: "group-work",
        favorite: true,
        runAsAdmin: false,
        notes: "",
        createdAt: iso(30),
        updatedAt: iso(0, 5),
        runCount: 64,
        lastRunAt: iso(0, 5),
      },
      {
        id: "demo-terminal",
        kind: "app",
        name: "Терминал Windows",
        path: "wt.exe",
        args: "-d X:\\hub",
        workingDir: "X:\\hub",
        description: "Быстрый терминал для сборок и скриптов",
        tags: ["консоль"],
        statusId: "paused",
        groupId: "group-tools",
        favorite: false,
        runAsAdmin: false,
        notes: "Добавить профиль для PowerShell 7.",
        createdAt: iso(12),
        updatedAt: iso(3),
        runCount: 31,
        lastRunAt: iso(3),
      },
      {
        id: "demo-godot",
        kind: "app",
        name: "Godot Engine",
        path: "C:\\Tools\\Godot\\Godot_v4.exe",
        args: "--path X:\\hub\\game",
        workingDir: "",
        description: "Движок для игрового прототипа",
        tags: ["игры", "прототип"],
        statusId: "idea",
        groupId: "group-games",
        favorite: false,
        runAsAdmin: false,
        notes: "Идея: маленький roguelike на 10 минут.",
        createdAt: iso(8),
        updatedAt: iso(4),
        runCount: 3,
        lastRunAt: iso(4),
      },
    ],
    storageRoot: "",
    accent: "#6c8cff",
    theme: "dark",
    tasks: [
      {
        id: "task-1",
        entryId: "demo-vscode",
        subjectId: "",
        text: "Настроить форматирование на сохранение",
        done: false,
        createdAt: iso(1),
      },
      {
        id: "task-2",
        entryId: "demo-folder",
        subjectId: "",
        text: "Разложить проекты по папкам: web / tools / games",
        done: false,
        createdAt: iso(2),
      },
      {
        id: "task-3",
        entryId: "demo-godot",
        subjectId: "",
        text: "Собрать вертикальный срез геймплея",
        done: true,
        createdAt: iso(6),
      },
      {
        id: "task-4",
        entryId: "",
        subjectId: "subject-isit",
        text: "Подготовить конспект к экзамену",
        done: false,
        createdAt: iso(1),
      },
    ],
  };
}

let cache: Store | null = null;

function persist(store: Store): void {
  cache = store;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // демо-режим без localStorage
  }
}

function load(): Store {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Store;
      if (parsed && Array.isArray(parsed.entries) && parsed.statuses?.length) {
        parsed.groups = Array.isArray(parsed.groups) ? parsed.groups : [];
        parsed.templates = Array.isArray(parsed.templates) ? parsed.templates : [];
        parsed.tasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
        parsed.storageRoot = parsed.storageRoot ?? "";
        parsed.accent = parsed.accent ?? "#6c8cff";
        parsed.theme = parsed.theme ?? "dark";
        parsed.subjects = Array.isArray(parsed.subjects)
          ? parsed.subjects
          : [];
        parsed.entries = parsed.entries.map((entry) => ({
          ...entry,
          groupId: entry.groupId ?? "",
          runAsAdmin: entry.runAsAdmin ?? false,
        }));
        parsed.tasks = parsed.tasks.map((task) => ({
          ...task,
          subjectId: task.subjectId ?? "",
        }));
        cache = parsed;
        return parsed;
      }
    }
  } catch {
    // повреждённые демо-данные — пересоздаём
  }
  const fresh = seed();
  persist(fresh);
  return fresh;
}

function findEntry(store: Store, id: string): Entry {
  const entry = store.entries.find((e) => e.id === id);
  if (!entry) throw new Error("Запись не найдена");
  return entry;
}

export function loadStore(): Promise<Store> {
  return Promise.resolve(load());
}

export function saveEntry(entry: Entry): Promise<Entry> {
  const store = load();
  const now = new Date().toISOString();
  let saved: Entry;
  if (!entry.id) {
    saved = {
      ...entry,
      id: `demo-${Date.now()}`,
      createdAt: now,
      updatedAt: now,
      runCount: 0,
      lastRunAt: null,
    };
    store.entries.push(saved);
  } else {
    const existing = findEntry(store, entry.id);
    saved = {
      ...entry,
      createdAt: existing.createdAt,
      runCount: existing.runCount,
      lastRunAt: existing.lastRunAt,
      updatedAt: now,
    };
    store.entries = store.entries.map((e) => (e.id === saved.id ? saved : e));
  }
  persist(store);
  return Promise.resolve(saved);
}

export function deleteEntry(id: string): Promise<void> {
  const store = load();
  store.entries = store.entries.filter((e) => e.id !== id);
  store.tasks = store.tasks.filter((t) => t.entryId !== id);
  persist(store);
  return Promise.resolve();
}

export function launchEntry(id: string): Promise<LaunchResult> {
  const store = load();
  const entry = findEntry(store, id);
  const updated: Entry = {
    ...entry,
    runCount: entry.runCount + 1,
    lastRunAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  store.entries = store.entries.map((e) => (e.id === id ? updated : e));
  persist(store);

  if (updated.kind === "app") {
    const timer = setTimeout(() => {
      running.delete(id);
      startedAt.delete(id);
      listeners.forEach((fn) => fn({ id, code: 0 }));
    }, 6000);
    running.set(id, timer);
    startedAt.set(id, Date.now());
    return Promise.resolve({ tracked: true, message: "Запущено (демо)", entry: updated });
  }

  return Promise.resolve({
    tracked: false,
    message: "Открыто в проводнике (демо)",
    entry: updated,
  });
}

export function stopEntry(id: string): Promise<boolean> {
  const timer = running.get(id);
  if (!timer) return Promise.resolve(false);
  clearTimeout(timer);
  running.delete(id);
  startedAt.delete(id);
  listeners.forEach((fn) => fn({ id, code: null }));
  return Promise.resolve(true);
}

export function runningIds(): Promise<string[]> {
  return Promise.resolve([...running.keys()]);
}

export function processStats(): Promise<ProcStat[]> {
  const now = Date.now();
  return Promise.resolve(
    [...running.keys()].map((id, index) => {
      const started = startedAt.get(id) ?? now;
      const seconds = Math.floor((now - started) / 1000);
      return {
        id,
        pid: 4000 + index,
        cpu: Math.round((1.5 + (seconds % 7) * 0.9) * 10) / 10,
        memory: (95 + (seconds % 40)) * 1024 * 1024,
        uptime: seconds,
      };
    }),
  );
}

export function saveStatus(status: Status): Promise<Status[]> {
  const store = load();
  if (!status.id) {
    store.statuses.push({ ...status, id: `status-${Date.now()}` });
  } else {
    store.statuses = store.statuses.map((s) => (s.id === status.id ? status : s));
  }
  persist(store);
  return Promise.resolve(store.statuses);
}

export function deleteStatus(id: string): Promise<Store> {
  const store = load();
  if (store.statuses.length <= 1) {
    return Promise.reject(new Error("Нельзя удалить последний статус"));
  }
  store.statuses = store.statuses.filter((s) => s.id !== id);
  const fallback = store.statuses[0]?.id ?? "";
  store.entries = store.entries.map((e) =>
    e.statusId === id ? { ...e, statusId: fallback } : e,
  );
  persist(store);
  return Promise.resolve(store);
}

export function moveStatus(id: string, delta: number): Promise<Status[]> {
  const store = load();
  const index = store.statuses.findIndex((s) => s.id === id);
  const target = index + delta;
  if (index >= 0 && target >= 0 && target < store.statuses.length) {
    const next = [...store.statuses];
    [next[index], next[target]] = [next[target], next[index]];
    store.statuses = next;
    persist(store);
  }
  return Promise.resolve(store.statuses);
}

export function saveGroup(group: Group): Promise<Group[]> {
  const store = load();
  if (!group.id) {
    store.groups.push({ ...group, id: `group-${Date.now()}` });
  } else {
    store.groups = store.groups.map((item) =>
      item.id === group.id ? group : item,
    );
  }
  persist(store);
  return Promise.resolve(store.groups);
}

export function deleteGroup(id: string): Promise<Store> {
  const store = load();
  store.groups = store.groups.filter((group) => group.id !== id);
  store.entries = store.entries.map((entry) =>
    entry.groupId === id ? { ...entry, groupId: "" } : entry,
  );
  persist(store);
  return Promise.resolve(store);
}

export function moveGroup(id: string, delta: number): Promise<Group[]> {
  const store = load();
  const index = store.groups.findIndex((group) => group.id === id);
  const target = index + delta;
  if (index >= 0 && target >= 0 && target < store.groups.length) {
    const next = [...store.groups];
    [next[index], next[target]] = [next[target], next[index]];
    store.groups = next;
    persist(store);
  }
  return Promise.resolve(store.groups);
}

export function saveTemplate(template: Template): Promise<Template[]> {
  const store = load();
  if (!template.id) {
    store.templates.push({ ...template, id: `tpl-${Date.now()}` });
  } else {
    store.templates = store.templates.map((item) =>
      item.id === template.id ? template : item,
    );
  }
  persist(store);
  return Promise.resolve(store.templates);
}

export function deleteTemplate(id: string): Promise<Template[]> {
  const store = load();
  store.templates = store.templates.filter((template) => template.id !== id);
  persist(store);
  return Promise.resolve(store.templates);
}

export function saveSubject(subject: Subject): Promise<Subject> {
  const store = load();
  let saved: Subject;
  if (!subject.id) {
    saved = {
      ...subject,
      id: `subject-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    store.subjects.push(saved);
  } else {
    const existing = store.subjects.find((item) => item.id === subject.id);
    if (!existing) return Promise.reject(new Error("Предмет не найден"));
    saved = { ...subject, createdAt: existing.createdAt };
    store.subjects = store.subjects.map((item) =>
      item.id === saved.id ? saved : item,
    );
  }
  persist(store);
  return Promise.resolve(saved);
}

export function deleteSubject(id: string): Promise<Store> {
  const store = load();
  store.subjects = store.subjects.filter((subject) => subject.id !== id);
  store.tasks = store.tasks.filter((task) => task.subjectId !== id);
  persist(store);
  return Promise.resolve(store);
}

export function saveTask(task: Task): Promise<Task> {
  const store = load();
  let saved: Task;
  if (!task.id) {
    saved = { ...task, id: `task-${Date.now()}`, done: false, createdAt: new Date().toISOString() };
    store.tasks.push(saved);
  } else {
    saved = task;
    store.tasks = store.tasks.map((t) => (t.id === task.id ? task : t));
  }
  persist(store);
  return Promise.resolve(saved);
}

export function deleteTask(id: string): Promise<void> {
  const store = load();
  store.tasks = store.tasks.filter((t) => t.id !== id);
  persist(store);
  return Promise.resolve();
}

export function openInExplorer(): Promise<void> {
  return Promise.resolve();
}

export function openTerminal(): Promise<void> {
  return Promise.resolve();
}

export function revealData(): Promise<void> {
  return Promise.resolve();
}

export function dataPath(): Promise<string> {
  return Promise.resolve("X:\\hub\\.dev\\data.json — демо-режим браузера");
}

export function backupStore(): Promise<string> {
  return Promise.resolve("C:\\Users\\kotee\\Hub\\data-backup-demo.json — демо-режим");
}

let demoDataDir = "C:\\Users\\kotee\\YandexDisk\\HubApp — демо";
let demoUpdateRepo = "";

function demoConfigInfo(): AppConfigInfo {
  return {
    dataPath: `${demoDataDir}\\data.json`,
    dataDir: demoDataDir,
    cloud: true,
    yandexRoot: "C:\\Users\\kotee\\YandexDisk",
    updateRepo: demoUpdateRepo,
    version: "0.6.0",
  };
}

export function appConfig(): Promise<AppConfigInfo> {
  return Promise.resolve(demoConfigInfo());
}

export function setDataDir(path: string): Promise<AppConfigInfo> {
  demoDataDir = path;
  return Promise.resolve(demoConfigInfo());
}

export function resetDataDir(): Promise<AppConfigInfo> {
  demoDataDir = "C:\\Users\\kotee\\HubApp";
  return Promise.resolve(demoConfigInfo());
}

export function setUpdateRepo(repo: string): Promise<AppConfigInfo> {
  demoUpdateRepo = repo;
  return Promise.resolve(demoConfigInfo());
}

export function yandexStatus(): Promise<YandexStatus> {
  return Promise.resolve({
    running: true,
    cloud: true,
    dataDir: demoDataDir,
    conflicts: [],
    lastModified: new Date().toISOString(),
  });
}

export function shareApp(destination: string): Promise<string> {
  return Promise.resolve(`${destination}\\Hub.exe`);
}

export function checkUpdate(): Promise<UpdateInfo> {
  return Promise.resolve({
    available: false,
    currentVersion: "0.6.0",
    version: "0.6.0",
    notes: "",
    url: null,
    shaUrl: null,
    size: 0,
  });
}

export function downloadUpdate(): Promise<string> {
  return Promise.resolve("Hub.update.cmd");
}

// ───────────────────────────── Демо-хранилище ─────────────────────────────

let demoStorageRoot = "C:\\Users\\kotee\\YandexDisk\\Hub — демо";
let demoFolders: string[] = ["Документы", "Дизайн"];
let demoFiles: StorageFile[] = [
  {
    name: "Презентация.pdf",
    path: "C:\\Users\\kotee\\YandexDisk\\Hub — демо\\Документы\\Презентация.pdf",
    folder: "Документы",
    size: 2_400_000,
    modified: iso(2),
    ext: "pdf",
  },
  {
    name: "референс.png",
    path: "C:\\Users\\kotee\\YandexDisk\\Hub — демо\\Дизайн\\референс.png",
    folder: "Дизайн",
    size: 840_000,
    modified: iso(1),
    ext: "png",
  },
  {
    name: "заметки.md",
    path: "C:\\Users\\kotee\\YandexDisk\\Hub — демо\\заметки.md",
    folder: "",
    size: 12_400,
    modified: iso(0, 2),
    ext: "md",
  },
];

function demoStorageInfo(): StorageInfo {
  return {
    root: demoStorageRoot,
    exists: true,
    files: demoFiles.length,
    totalBytes: demoFiles.reduce((sum, file) => sum + file.size, 0),
    freeBytes: 42 * 1024 * 1024 * 1024,
    yandex: true,
  };
}

export function storageInfo(): Promise<StorageInfo> {
  return Promise.resolve(demoStorageInfo());
}

export function storageSetRoot(path: string): Promise<StorageInfo> {
  demoStorageRoot = path;
  return Promise.resolve(demoStorageInfo());
}

export function storageFolders(): Promise<StorageFolder[]> {
  return Promise.resolve(
    demoFolders.map((name) => {
      const files = demoFiles.filter((file) => file.folder === name);
      return {
        name,
        files: files.length,
        totalBytes: files.reduce((sum, file) => sum + file.size, 0),
      };
    }),
  );
}

export function searchStorage(
  query: string,
  folder: string | null,
): Promise<SearchHit[]> {
  const needle = query.trim().toLowerCase();
  return Promise.resolve(
    demoFiles
      .filter(
        (file) =>
          (folder === null || file.folder === folder) &&
          file.name.toLowerCase().includes(needle),
      )
      .map((file) => ({
        ...file,
        snippet: `Совпадение в имени файла: ${file.name}`,
        matches: 1,
      })),
  );
}

export function storageList(folder: string | null): Promise<StorageFile[]> {
  const files = demoFiles
    .filter((file) =>
      folder === null ? true : file.folder === folder,
    )
    .sort((a, b) => b.modified.localeCompare(a.modified));
  return Promise.resolve(files);
}

export function storageImport(
  folder: string | null,
  paths: string[],
): Promise<number> {
  const target = folder ?? "";
  if (target && !demoFolders.includes(target)) {
    demoFolders.push(target);
  }

  for (const path of paths) {
    const base = path.split(/[\\/]/).pop() ?? "file";
    const dot = base.lastIndexOf(".");
    const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
    const name = base;
    const candidate = `${demoStorageRoot}\\${target ? `${target}\\` : ""}${name}`;
    demoFiles.push({
      name,
      path: candidate,
      folder: target,
      size: 64_000 + Math.round(Math.random() * 2_000_000),
      modified: new Date().toISOString(),
      ext,
    });
  }

  return Promise.resolve(paths.length);
}

export function storageMove(
  paths: string[],
  folder: string | null,
): Promise<number> {
  const target = folder ?? "";
  let moved = 0;
  demoFiles = demoFiles.map((file) => {
    if (!paths.includes(file.path) || file.folder === target) return file;
    moved += 1;
    return {
      ...file,
      folder: target,
      path: `${demoStorageRoot}\\${target ? `${target}\\` : ""}${file.name}`,
    };
  });
  return Promise.resolve(moved);
}

export function storageDelete(path: string): Promise<void> {
  demoFiles = demoFiles.filter((file) => file.path !== path);
  return Promise.resolve();
}

export function setAccent(accent: string): Promise<string> {
  const store = load();
  store.accent = accent;
  persist(store);
  return Promise.resolve(accent);
}

export function setTheme(theme: string): Promise<string> {
  const store = load();
  store.theme = theme;
  persist(store);
  return Promise.resolve(theme);
}

export function fileThumbnail(): Promise<string> {
  return Promise.resolve("");
}

export function storageOpen(): Promise<void> {
  return Promise.resolve();
}

export function storageFileData(): Promise<string> {
  return Promise.reject(new Error("PDF-превью доступно в приложении"));
}

export function storageCreateFolder(name: string): Promise<string> {
  const clean = name.trim();
  if (!clean) return Promise.reject(new Error("Укажите название папки"));
  if (demoFolders.includes(clean)) {
    return Promise.reject(new Error("Папка уже существует"));
  }
  demoFolders.push(clean);
  return Promise.resolve(clean);
}

export function storageDeleteFolder(name: string): Promise<void> {
  if (demoFiles.some((file) => file.folder === name)) {
    return Promise.reject(new Error("Папка не пуста — сначала удалите файлы"));
  }
  demoFolders = demoFolders.filter((folder) => folder !== name);
  return Promise.resolve();
}

export function inspectPath(path: string): Promise<PathInfo> {
  const clean = path.replace(/[\\/]+$/, "");
  const name = clean.split(/[\\/]/).pop() ?? path;
  const kind = /\.(exe|lnk|bat|cmd|url)$/i.test(name) ? "app" : "folder";
  return Promise.resolve({ path, name, kind, exists: true });
}

export function startupPath(): Promise<string | null> {
  return Promise.resolve(null);
}

export function contextMenuStatus(): Promise<boolean> {
  return Promise.resolve(false);
}

export function setContextMenu(enabled: boolean): Promise<boolean> {
  return Promise.resolve(enabled);
}

export function onAddPath(): Promise<() => void> {
  return Promise.resolve(() => {});
}

export function onExited(cb: ExitListener): Promise<() => void> {
  listeners.add(cb);
  return Promise.resolve(() => listeners.delete(cb));
}

export const isMock = !isTauri;
