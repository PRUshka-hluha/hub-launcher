import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isTauri } from "./env";
import * as demo from "./mock";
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

export const api = {
  loadStore: (): Promise<Store> =>
    isTauri ? invoke<Store>("load_store") : demo.loadStore(),

  saveEntry: (entry: Entry): Promise<Entry> =>
    isTauri ? invoke<Entry>("save_entry", { entry }) : demo.saveEntry(entry),

  deleteEntry: (id: string): Promise<void> =>
    isTauri ? invoke<void>("delete_entry", { id }) : demo.deleteEntry(id),

  launchEntry: (id: string): Promise<LaunchResult> =>
    isTauri ? invoke<LaunchResult>("launch_entry", { id }) : demo.launchEntry(id),

  stopEntry: (id: string): Promise<boolean> =>
    isTauri ? invoke<boolean>("stop_entry", { id }) : demo.stopEntry(id),

  runningIds: (): Promise<string[]> =>
    isTauri ? invoke<string[]>("running_ids") : demo.runningIds(),

  processStats: (): Promise<ProcStat[]> =>
    isTauri ? invoke<ProcStat[]>("process_stats") : demo.processStats(),

  saveStatus: (status: Status): Promise<Status[]> =>
    isTauri ? invoke<Status[]>("save_status", { status }) : demo.saveStatus(status),

  deleteStatus: (id: string): Promise<Store> =>
    isTauri ? invoke<Store>("delete_status", { id }) : demo.deleteStatus(id),

  moveStatus: (id: string, delta: number): Promise<Status[]> =>
    isTauri ? invoke<Status[]>("move_status", { id, delta }) : demo.moveStatus(id, delta),

  saveGroup: (group: Group): Promise<Group[]> =>
    isTauri ? invoke<Group[]>("save_group", { group }) : demo.saveGroup(group),

  deleteGroup: (id: string): Promise<Store> =>
    isTauri ? invoke<Store>("delete_group", { id }) : demo.deleteGroup(id),

  moveGroup: (id: string, delta: number): Promise<Group[]> =>
    isTauri ? invoke<Group[]>("move_group", { id, delta }) : demo.moveGroup(id, delta),

  saveTemplate: (template: Template): Promise<Template[]> =>
    isTauri
      ? invoke<Template[]>("save_template", { template })
      : demo.saveTemplate(template),

  deleteTemplate: (id: string): Promise<Template[]> =>
    isTauri ? invoke<Template[]>("delete_template", { id }) : demo.deleteTemplate(id),

  saveSubject: (subject: Subject): Promise<Subject> =>
    isTauri
      ? invoke<Subject>("save_subject", { subject })
      : demo.saveSubject(subject),

  deleteSubject: (id: string): Promise<Store> =>
    isTauri
      ? invoke<Store>("delete_subject", { id })
      : demo.deleteSubject(id),

  saveTask: (task: Task): Promise<Task> =>
    isTauri ? invoke<Task>("save_task", { task }) : demo.saveTask(task),

  deleteTask: (id: string): Promise<void> =>
    isTauri ? invoke<void>("delete_task", { id }) : demo.deleteTask(id),

  openInExplorer: (path: string): Promise<void> =>
    isTauri ? invoke<void>("open_in_explorer", { path }) : demo.openInExplorer(),

  openTerminal: (path: string): Promise<void> =>
    isTauri ? invoke<void>("open_terminal", { path }) : demo.openTerminal(),

  revealData: (): Promise<void> =>
    isTauri ? invoke<void>("reveal_data") : demo.revealData(),

  dataPath: (): Promise<string> =>
    isTauri ? invoke<string>("data_path") : demo.dataPath(),

  backupStore: (): Promise<string> =>
    isTauri ? invoke<string>("backup_store") : demo.backupStore(),

  appConfig: (): Promise<AppConfigInfo> =>
    isTauri ? invoke<AppConfigInfo>("app_config") : demo.appConfig(),

  setDataDir: (path: string): Promise<AppConfigInfo> =>
    isTauri
      ? invoke<AppConfigInfo>("set_data_dir", { path })
      : demo.setDataDir(path),

  resetDataDir: (): Promise<AppConfigInfo> =>
    isTauri ? invoke<AppConfigInfo>("reset_data_dir") : demo.resetDataDir(),

  setUpdateRepo: (repo: string): Promise<AppConfigInfo> =>
    isTauri
      ? invoke<AppConfigInfo>("set_update_repo", { repo })
      : demo.setUpdateRepo(repo),

  yandexStatus: (): Promise<YandexStatus> =>
    isTauri ? invoke<YandexStatus>("yandex_status") : demo.yandexStatus(),

  shareApp: (destination: string): Promise<string> =>
    isTauri
      ? invoke<string>("share_app", { destination })
      : demo.shareApp(destination),

  restartApp: (): Promise<void> =>
    isTauri ? invoke<void>("restart_app") : Promise.resolve(),

  checkUpdate: (): Promise<UpdateInfo> =>
    isTauri ? invoke<UpdateInfo>("check_update") : demo.checkUpdate(),

  downloadUpdate: (
    url: string,
    shaUrl: string | null,
    size: number,
  ): Promise<string> =>
    isTauri
      ? invoke<string>("download_update", { url, shaUrl, size })
      : demo.downloadUpdate(),

  applyUpdate: (): Promise<void> =>
    isTauri ? invoke<void>("apply_update") : Promise.resolve(),

  contextMenuStatus: (): Promise<boolean> =>
    isTauri ? invoke<boolean>("context_menu_status") : demo.contextMenuStatus(),

  setContextMenu: (enabled: boolean): Promise<boolean> =>
    isTauri
      ? invoke<boolean>("set_context_menu", { enabled })
      : demo.setContextMenu(enabled),

  startupPath: (): Promise<string | null> =>
    isTauri ? invoke<string | null>("startup_path") : demo.startupPath(),

  inspectPath: (path: string): Promise<PathInfo> =>
    isTauri ? invoke<PathInfo>("inspect_path", { path }) : demo.inspectPath(path),

  storageInfo: (): Promise<StorageInfo> =>
    isTauri ? invoke<StorageInfo>("storage_info") : demo.storageInfo(),

  storageSetRoot: (path: string): Promise<StorageInfo> =>
    isTauri
      ? invoke<StorageInfo>("storage_set_root", { path })
      : demo.storageSetRoot(path),

  storageFolders: (): Promise<StorageFolder[]> =>
    isTauri ? invoke<StorageFolder[]>("storage_folders") : demo.storageFolders(),

  storageList: (folder: string | null): Promise<StorageFile[]> =>
    isTauri
      ? invoke<StorageFile[]>("storage_list", { folder })
      : demo.storageList(folder),

  searchStorage: (
    query: string,
    folder: string | null,
  ): Promise<SearchHit[]> =>
    isTauri
      ? invoke<SearchHit[]>("search_storage", { query, folder })
      : demo.searchStorage(query, folder),

  storageImport: (
    folder: string | null,
    paths: string[],
  ): Promise<number> =>
    isTauri
      ? invoke<number>("storage_import", { folder, paths })
      : demo.storageImport(folder, paths),

  storageMove: (paths: string[], folder: string | null): Promise<number> =>
    isTauri
      ? invoke<number>("storage_move", { paths, folder })
      : demo.storageMove(paths, folder),

  storageFileData: (path: string): Promise<string> =>
    isTauri
      ? invoke<string>("storage_file_data", { path })
      : demo.storageFileData(),

  storageDelete: (path: string): Promise<void> =>
    isTauri ? invoke<void>("storage_delete", { path }) : demo.storageDelete(path),

  setAccent: (accent: string): Promise<string> =>
    isTauri ? invoke<string>("set_accent", { accent }) : demo.setAccent(accent),

  setTheme: (theme: string): Promise<string> =>
    isTauri ? invoke<string>("set_theme", { theme }) : demo.setTheme(theme),

  setWindowTheme: (theme: string): Promise<void> =>
    isTauri
      ? invoke<void>("set_window_theme", { theme })
      : Promise.resolve(),

  fileThumbnail: (
    path: string,
    size = 64,
    thumbnail = false,
  ): Promise<string> =>
    isTauri
      ? invoke<string>("file_thumbnail", { path, size, thumbnail })
      : demo.fileThumbnail(),

  storageOpen: (path: string): Promise<void> =>
    isTauri ? invoke<void>("storage_open", { path }) : demo.storageOpen(),

  storageCreateFolder: (name: string): Promise<string> =>
    isTauri
      ? invoke<string>("storage_create_folder", { name })
      : demo.storageCreateFolder(name),

  storageDeleteFolder: (name: string): Promise<void> =>
    isTauri
      ? invoke<void>("storage_delete_folder", { name })
      : demo.storageDeleteFolder(name),

  onAddPath: (cb: (path: string) => void): Promise<() => void> =>
    isTauri
      ? listen<string>("add-path", (event) => cb(event.payload))
      : demo.onAddPath(),

  onExited: (cb: (payload: { id: string; code: number | null }) => void): Promise<() => void> =>
    isTauri
      ? listen<{ id: string; code: number | null }>("entry-exited", (e) => cb(e.payload))
      : demo.onExited(cb),
};
