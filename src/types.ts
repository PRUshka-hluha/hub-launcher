export type EntryKind = "app" | "folder";

export interface Entry {
  id: string;
  kind: EntryKind;
  name: string;
  path: string;
  args: string;
  workingDir: string;
  description: string;
  tags: string[];
  statusId: string;
  groupId: string;
  favorite: boolean;
  runAsAdmin: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
  runCount: number;
  lastRunAt: string | null;
}

export interface Status {
  id: string;
  name: string;
  color: string;
}

export interface Group {
  id: string;
  name: string;
  color: string;
}

export interface Template {
  id: string;
  name: string;
  kind: EntryKind;
  description: string;
  tags: string[];
  statusId: string;
  groupId: string;
}

export interface Subject {
  id: string;
  name: string;
  color: string;
  folder: string;
  description: string;
  examAt: string;
  notes: string;
  createdAt: string;
}

export interface Task {
  id: string;
  entryId: string;
  subjectId: string;
  text: string;
  done: boolean;
  createdAt: string;
}

export interface Store {
  entries: Entry[];
  statuses: Status[];
  groups: Group[];
  templates: Template[];
  subjects: Subject[];
  tasks: Task[];
  storageRoot: string;
  accent: string;
  theme: string;
}

export interface AppConfigInfo {
  dataPath: string;
  dataDir: string;
  cloud: boolean;
  yandexRoot: string;
  updateRepo: string;
  version: string;
}

export interface YandexStatus {
  running: boolean;
  cloud: boolean;
  dataDir: string;
  conflicts: string[];
  lastModified: string | null;
}

export interface UpdateInfo {
  available: boolean;
  currentVersion: string;
  version: string;
  notes: string;
  url: string | null;
  shaUrl: string | null;
  size: number;
}

export interface StorageInfo {
  root: string;
  exists: boolean;
  files: number;
  totalBytes: number;
  freeBytes: number;
  yandex: boolean;
}

export interface StorageFile {
  name: string;
  path: string;
  folder: string;
  size: number;
  modified: string;
  ext: string;
}

export interface StorageFolder {
  name: string;
  files: number;
  totalBytes: number;
}

export interface SearchHit {
  name: string;
  path: string;
  folder: string;
  size: number;
  modified: string;
  ext: string;
  snippet: string;
  matches: number;
}

export interface PathInfo {
  path: string;
  name: string;
  kind: EntryKind;
  exists: boolean;
}

export interface ProcStat {
  id: string;
  pid: number;
  cpu: number;
  memory: number;
  uptime: number;
}

export interface LaunchResult {
  tracked: boolean;
  message: string;
  entry: Entry;
}

export type Filter =
  | { type: "all" }
  | { type: "favorites" }
  | { type: "tasks" }
  | { type: "status"; id: string }
  | { type: "group"; id: string };

export type SortMode = "recent" | "name" | "runs";

export interface Toast {
  id: number;
  kind: "ok" | "error";
  text: string;
}

export function emptyEntry(statusId: string): Entry {
  const now = new Date().toISOString();
  return {
    id: "",
    kind: "app",
    name: "",
    path: "",
    args: "",
    workingDir: "",
    description: "",
    tags: [],
    statusId,
    groupId: "",
    favorite: false,
    runAsAdmin: false,
    notes: "",
    createdAt: now,
    updatedAt: now,
    runCount: 0,
    lastRunAt: null,
  };
}

export function baseName(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  const part = clean.split(/[\\/]/).pop() ?? clean;
  return part.replace(/\.(exe|lnk|url|bat|cmd)$/i, "");
}
