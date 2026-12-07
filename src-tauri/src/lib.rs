use std::collections::HashMap;
use std::fs;
use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use base64::Engine;
use image::{ImageFormat, RgbaImage};
use sha2::{Digest, Sha256};

use serde::{Deserialize, Serialize};
use sysinfo::{Disks, Pid, ProcessesToUpdate, System};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_autostart::MacosLauncher;
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;

#[cfg(windows)]
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle, RawHandle};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
use windows_sys::Win32::Foundation::{
    GetLastError, ERROR_CANCELLED, WAIT_FAILED, WAIT_OBJECT_0,
};
#[cfg(windows)]
use windows_sys::Win32::System::Threading::{
    GetExitCodeProcess, GetProcessId, WaitForSingleObject,
};
#[cfg(windows)]
use windows_sys::Win32::UI::Shell::{
    ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
};
#[cfg(windows)]
use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

#[cfg(windows)]
use windows::core::HSTRING;
#[cfg(windows)]
use windows::Win32::Foundation::SIZE;
#[cfg(windows)]
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, SelectObject,
    BITMAP, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP, HGDIOBJ,
};
#[cfg(windows)]
use windows::Win32::System::Com::{
    CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, IBindCtx,
};
#[cfg(windows)]
use windows::Win32::UI::Shell::{
    IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF,
    SIIGBF_BIGGERSIZEOK, SIIGBF_ICONONLY, SIIGBF_THUMBNAILONLY,
};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

// ───────────────────────────── Модель данных ─────────────────────────────

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct Entry {
    id: String,
    kind: String, // "app" | "folder"
    name: String,
    path: String,
    args: String,
    working_dir: String,
    description: String,
    tags: Vec<String>,
    status_id: String,
    group_id: String,
    favorite: bool,
    run_as_admin: bool,
    notes: String,
    created_at: String,
    updated_at: String,
    run_count: u64,
    last_run_at: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct Status {
    id: String,
    name: String,
    color: String,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct Group {
    id: String,
    name: String,
    color: String,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct Template {
    id: String,
    name: String,
    kind: String,
    description: String,
    tags: Vec<String>,
    status_id: String,
    group_id: String,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct Subject {
    id: String,
    name: String,
    color: String,
    folder: String,
    description: String,
    exam_at: String,
    notes: String,
    created_at: String,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct Task {
    id: String,
    entry_id: String,
    subject_id: String,
    text: String,
    done: bool,
    created_at: String,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct Store {
    entries: Vec<Entry>,
    statuses: Vec<Status>,
    groups: Vec<Group>,
    templates: Vec<Template>,
    subjects: Vec<Subject>,
    tasks: Vec<Task>,
    storage_root: String,
    accent: String,
    theme: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct LaunchResult {
    tracked: bool,
    message: String,
    entry: Entry,
}

enum RunningKind {
    Child(Child),
    Elevated(OwnedHandle),
}

struct RunningProc {
    kind: RunningKind,
    pid: u32,
    started: Instant,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ProcStat {
    id: String,
    pid: u32,
    cpu: f32,
    memory: u64,
    uptime: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StorageInfo {
    root: String,
    exists: bool,
    files: usize,
    total_bytes: u64,
    free_bytes: u64,
    yandex: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StorageFile {
    name: String,
    path: String,
    folder: String,
    size: u64,
    modified: String,
    ext: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StorageFolder {
    name: String,
    files: usize,
    total_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PathInfo {
    path: String,
    name: String,
    kind: String,
    exists: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppConfigInfo {
    data_path: String,
    data_dir: String,
    cloud: bool,
    yandex_root: String,
    update_repo: String,
    version: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct YandexStatus {
    running: bool,
    cloud: bool,
    data_dir: String,
    conflicts: Vec<String>,
    last_modified: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SearchHit {
    name: String,
    path: String,
    folder: String,
    size: u64,
    modified: String,
    ext: String,
    snippet: String,
    matches: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInfo {
    available: bool,
    current_version: String,
    version: String,
    notes: String,
    url: Option<String>,
    sha_url: Option<String>,
    size: u64,
}

struct AppState {
    store: Mutex<Store>,
    running: Mutex<HashMap<String, RunningProc>>,
    sys: Mutex<System>,
    thumbs: Mutex<HashMap<String, String>>,
    text_cache: Mutex<HashMap<String, (u64, String)>>,
    path: PathBuf,
}

// ───────────────────────────── Вспомогательное ─────────────────────────────

fn now() -> String {
    chrono::Local::now().to_rfc3339()
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct AppConfig {
    data_dir: String,
    update_repo: String,
}

fn config_dir() -> PathBuf {
    if let Ok(dir) = std::env::var("HUB_CONFIG_DIR") {
        return PathBuf::from(dir);
    }
    #[cfg(debug_assertions)]
    {
        return PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .map(|path| path.to_path_buf())
            .unwrap_or_else(|| PathBuf::from("."));
    }
    #[cfg(not(debug_assertions))]
    {
        std::env::current_exe()
            .ok()
            .and_then(|path| path.parent().map(|dir| dir.to_path_buf()))
            .unwrap_or_else(|| PathBuf::from("."))
    }
}

fn config_file() -> PathBuf {
    config_dir().join("hub.config.json")
}

fn expand_env(input: &str) -> String {
    let mut output = String::new();
    let mut chars = input.chars().peekable();

    while let Some(ch) = chars.next() {
        if ch != '%' {
            output.push(ch);
            continue;
        }

        let mut name = String::new();
        let mut closed = false;
        while let Some(next) = chars.next() {
            if next == '%' {
                closed = true;
                break;
            }
            name.push(next);
        }

        if closed {
            if let Ok(value) = std::env::var(&name) {
                output.push_str(&value);
            } else {
                output.push('%');
                output.push_str(&name);
                output.push('%');
            }
        } else {
            output.push('%');
            output.push_str(&name);
        }
    }

    output
}

fn load_config() -> AppConfig {
    fs::read_to_string(config_file())
        .ok()
        .and_then(|text| serde_json::from_str::<AppConfig>(&text).ok())
        .unwrap_or_default()
}

fn save_config(config: &AppConfig) -> Result<(), String> {
    let path = config_file();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Не удалось сохранить настройки: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Не удалось сохранить настройки: {e}"))
}

fn default_data_file() -> PathBuf {
    #[cfg(debug_assertions)]
    {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .map(|p| p.join(".dev"))
            .unwrap_or_else(|| PathBuf::from(".dev"))
            .join("data.json")
    }
    #[cfg(not(debug_assertions))]
    {
        std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.to_path_buf()))
            .unwrap_or_else(|| PathBuf::from("."))
            .join("data.json")
    }
}

fn data_file() -> PathBuf {
    if let Ok(dir) = std::env::var("HUB_DATA_DIR") {
        return PathBuf::from(dir).join("data.json");
    }

    let config = load_config();
    if !config.data_dir.trim().is_empty() {
        return PathBuf::from(expand_env(&config.data_dir)).join("data.json");
    }

    default_data_file()
}

fn default_statuses() -> Vec<Status> {
    vec![
        Status { id: "idea".into(), name: "Идея".into(), color: "#8b909a".into() },
        Status { id: "active".into(), name: "В работе".into(), color: "#6c8cff".into() },
        Status { id: "paused".into(), name: "На паузе".into(), color: "#f5b544".into() },
        Status { id: "done".into(), name: "Готово".into(), color: "#37d67a".into() },
        Status { id: "archive".into(), name: "Архив".into(), color: "#6b7280".into() },
    ]
}

fn yandex_root() -> Option<PathBuf> {
    std::env::var("USERPROFILE")
        .ok()
        .map(|profile| PathBuf::from(profile).join("YandexDisk"))
        .filter(|path| path.is_dir())
}

fn is_cloud_path(path: &Path) -> bool {
    yandex_root()
        .map(|root| path.starts_with(root))
        .unwrap_or(false)
        || path.to_string_lossy().to_lowercase().contains("yandexdisk")
}

fn app_config_info() -> AppConfigInfo {
    let config = load_config();
    let data_path = data_file();
    let data_dir = data_path
        .parent()
        .map(|path| path.to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."));

    AppConfigInfo {
        data_path: data_path.to_string_lossy().to_string(),
        data_dir: data_dir.to_string_lossy().to_string(),
        cloud: is_cloud_path(&data_dir),
        yandex_root: yandex_root()
            .map(|path| path.to_string_lossy().to_string())
            .unwrap_or_default(),
        update_repo: config.update_repo,
        version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

fn default_store() -> Store {
    Store {
        entries: Vec::new(),
        statuses: default_statuses(),
        groups: Vec::new(),
        templates: Vec::new(),
        subjects: Vec::new(),
        tasks: Vec::new(),
        storage_root: String::new(),
        accent: "#6c8cff".into(),
        theme: "dark".into(),
    }
}

fn load_store_from(path: &Path) -> Store {
    if let Ok(text) = fs::read_to_string(path) {
        if let Ok(mut store) = serde_json::from_str::<Store>(&text) {
            if store.statuses.is_empty() {
                store.statuses = default_statuses();
            }
            if store.accent.trim().is_empty() {
                store.accent = "#6c8cff".into();
            }
            if !matches!(store.theme.as_str(), "dark" | "light" | "system") {
                store.theme = "dark".into();
            }
            return store;
        }
        let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
        let broken = path.with_extension(format!("broken-{stamp}.json"));
        let _ = fs::copy(path, broken);
    }

    let backup = path.with_extension("json.bak");
    if let Ok(text) = fs::read_to_string(&backup) {
        if let Ok(mut store) = serde_json::from_str::<Store>(&text) {
            if store.statuses.is_empty() {
                store.statuses = default_statuses();
            }
            if store.accent.trim().is_empty() {
                store.accent = "#6c8cff".into();
            }
            if !matches!(store.theme.as_str(), "dark" | "light" | "system") {
                store.theme = "dark".into();
            }
            return store;
        }
    }

    default_store()
}

fn persist(state: &AppState, store: &Store) -> Result<(), String> {
    if let Some(parent) = state.path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let json = serde_json::to_string_pretty(store)
        .map_err(|e| format!("Не удалось сериализовать данные: {e}"))?;
    if state.path.exists() {
        let _ = fs::copy(&state.path, state.path.with_extension("json.bak"));
    }
    let tmp = state.path.with_extension("json.tmp");
    fs::write(&tmp, json).map_err(|e| format!("Не удалось записать данные: {e}"))?;
    let _ = fs::remove_file(&state.path);
    fs::rename(&tmp, &state.path).map_err(|e| format!("Не удалось сохранить данные: {e}"))?;
    Ok(())
}

fn bump_stats(state: &AppState, id: &str) -> Result<Entry, String> {
    let mut store = state.store.lock().unwrap();
    let entry = store
        .entries
        .iter_mut()
        .find(|e| e.id == id)
        .ok_or_else(|| "Запись не найдена".to_string())?;
    entry.run_count += 1;
    entry.last_run_at = Some(now());
    entry.updated_at = now();
    let updated = entry.clone();
    persist(state, &store)?;
    Ok(updated)
}

fn watch_process(app: AppHandle, id: String) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(400));

        let state = app.state::<AppState>();
        let outcome: Option<Option<i32>> = {
            let mut running = state.running.lock().unwrap();
            match running.get_mut(&id) {
                Some(proc) => match &mut proc.kind {
                    RunningKind::Child(child) => match child.try_wait() {
                        Ok(Some(status)) => Some(status.code()),
                        Ok(None) => None,
                        Err(_) => Some(None),
                    },
                    RunningKind::Elevated(handle) => {
                        let raw = handle.as_raw_handle();
                        let wait = unsafe {
                            WaitForSingleObject(
                                raw as windows_sys::Win32::Foundation::HANDLE,
                                0,
                            )
                        };
                        if wait == WAIT_OBJECT_0 {
                            let mut exit = 0u32;
                            unsafe {
                                GetExitCodeProcess(
                                    raw as windows_sys::Win32::Foundation::HANDLE,
                                    &mut exit,
                                );
                            }
                            Some(Some(exit as i32))
                        } else if wait == WAIT_FAILED {
                            Some(None)
                        } else {
                            None
                        }
                    }
                },
                None => return,
            }
        };

        if let Some(code) = outcome {
            {
                let mut running = state.running.lock().unwrap();
                running.remove(&id);
            }
            let _ = app.emit(
                "entry-exited",
                serde_json::json!({ "id": id, "code": code }),
            );
            return;
        }
    });
}

fn spawn_hidden(cmd: &mut Command) -> std::io::Result<Child> {
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.spawn()
}

fn to_wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

fn launch_elevated(entry: &Entry) -> Result<(OwnedHandle, u32), String> {
    let verb = to_wide("runas");
    let file = to_wide(&entry.path);
    let params = if entry.args.trim().is_empty() {
        None
    } else {
        Some(to_wide(&entry.args))
    };
    let directory = if entry.working_dir.trim().is_empty() {
        None
    } else {
        Some(to_wide(&entry.working_dir))
    };

    let mut info: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
    info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
    info.fMask = SEE_MASK_NOCLOSEPROCESS;
    info.lpVerb = verb.as_ptr();
    info.lpFile = file.as_ptr();
    info.lpParameters = params
        .as_ref()
        .map(|value| value.as_ptr())
        .unwrap_or(std::ptr::null());
    info.lpDirectory = directory
        .as_ref()
        .map(|value| value.as_ptr())
        .unwrap_or(std::ptr::null());
    info.nShow = SW_SHOWNORMAL;

    let ok = unsafe { ShellExecuteExW(&mut info) };
    if ok == 0 {
        let code = unsafe { GetLastError() };
        if code == ERROR_CANCELLED {
            return Err("Запуск от имени администратора отменён".into());
        }
        return Err(format!(
            "Не удалось запустить от имени администратора (код {code})"
        ));
    }

    if info.hProcess.is_null() {
        return Err("Windows не вернул процесс после elevated-запуска".into());
    }

    let pid = unsafe { GetProcessId(info.hProcess) };
    let handle = unsafe { OwnedHandle::from_raw_handle(info.hProcess as RawHandle) };
    Ok((handle, pid))
}

// ───────────────────────────── Команды ─────────────────────────────

#[tauri::command]
fn load_store(state: State<AppState>) -> Store {
    state.store.lock().unwrap().clone()
}

#[tauri::command]
fn save_entry(state: State<AppState>, mut entry: Entry) -> Result<Entry, String> {
    entry.name = entry.name.trim().to_string();
    entry.path = entry.path.trim().to_string();
    if entry.name.is_empty() {
        return Err("Укажите название".into());
    }
    if entry.path.is_empty() {
        return Err("Укажите путь к файлу или папке".into());
    }
    if entry.kind.is_empty() {
        entry.kind = "app".into();
    }

    let timestamp = now();
    let mut store = state.store.lock().unwrap();

    if entry.status_id.is_empty() {
        entry.status_id = store
            .statuses
            .first()
            .map(|s| s.id.clone())
            .unwrap_or_default();
    }

    if entry.id.is_empty() {
        entry.id = uuid::Uuid::new_v4().to_string();
        entry.created_at = timestamp.clone();
        entry.updated_at = timestamp;
        entry.run_count = 0;
        entry.last_run_at = None;
        store.entries.push(entry.clone());
    } else {
        let existing = store
            .entries
            .iter_mut()
            .find(|e| e.id == entry.id)
            .ok_or_else(|| "Запись не найдена".to_string())?;
        entry.created_at = existing.created_at.clone();
        entry.run_count = existing.run_count;
        entry.last_run_at = existing.last_run_at.clone();
        entry.updated_at = timestamp;
        *existing = entry.clone();
    }

    persist(&state, &store)?;
    Ok(entry)
}

#[tauri::command]
fn delete_entry(state: State<AppState>, id: String) -> Result<(), String> {
    {
        let mut running = state.running.lock().unwrap();
        if let Some(proc) = running.remove(&id) {
            if let RunningKind::Child(mut child) = proc.kind {
                let _ = child.kill();
            }
        }
    }
    let mut store = state.store.lock().unwrap();
    store.entries.retain(|e| e.id != id);
    store.tasks.retain(|t| t.entry_id != id);
    persist(&state, &store)
}

#[tauri::command]
fn launch_entry(
    app: AppHandle,
    state: State<AppState>,
    id: String,
) -> Result<LaunchResult, String> {
    let entry = {
        let store = state.store.lock().unwrap();
        store
            .entries
            .iter()
            .find(|e| e.id == id)
            .cloned()
            .ok_or_else(|| "Запись не найдена".to_string())?
    };

    if entry.kind == "folder" {
        let path = PathBuf::from(&entry.path);
        if !path.exists() {
            return Err(format!("Папка не найдена: {}", entry.path));
        }
        Command::new("explorer")
            .arg(&entry.path)
            .spawn()
            .map_err(|e| format!("Не удалось открыть папку: {e}"))?;
        let updated = bump_stats(&state, &id)?;
        return Ok(LaunchResult {
            tracked: false,
            message: "Открыто в проводнике".into(),
            entry: updated,
        });
    }

    let path = PathBuf::from(&entry.path);
    if !path.exists() {
        return Err(format!("Файл не найден: {}", entry.path));
    }

    let args = if entry.args.trim().is_empty() {
        Vec::new()
    } else {
        shell_words::split(&entry.args).map_err(|e| format!("Ошибка в аргументах: {e}"))?
    };

    let working_dir = if entry.working_dir.trim().is_empty() {
        path.parent().map(|p| p.to_path_buf())
    } else {
        Some(PathBuf::from(&entry.working_dir))
    };
    if let Some(dir) = &working_dir {
        if !dir.exists() {
            return Err(format!("Рабочая папка не найдена: {}", dir.display()));
        }
    }

    if state.running.lock().unwrap().contains_key(&id) {
        return Err("Приложение уже запущено".into());
    }

    if entry.run_as_admin {
        let (handle, pid) = launch_elevated(&entry)?;
        state.running.lock().unwrap().insert(
            id.clone(),
            RunningProc {
                kind: RunningKind::Elevated(handle),
                pid,
                started: Instant::now(),
            },
        );
        watch_process(app.clone(), id.clone());
        let updated = bump_stats(&state, &id)?;
        return Ok(LaunchResult {
            tracked: true,
            message: "Запущено от имени администратора".into(),
            entry: updated,
        });
    }

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    let tracked = match ext.as_str() {
        "lnk" | "url" => {
            let target = path.to_string_lossy().to_string();
            let mut cmd = Command::new("cmd");
            cmd.args(["/C", "start", "", target.as_str()]);
            cmd.args(&args);
            if let Some(dir) = &working_dir {
                cmd.current_dir(dir);
            }
            spawn_hidden(&mut cmd).map_err(|e| format!("Не удалось открыть: {e}"))?;
            false
        }
        _ => {
            let mut cmd = if ext == "bat" || ext == "cmd" {
                let mut c = Command::new("cmd");
                c.arg("/C").arg(&path);
                c
            } else {
                Command::new(&path)
            };
            cmd.args(&args);
            if let Some(dir) = &working_dir {
                cmd.current_dir(dir);
            }
            let mut running = state.running.lock().unwrap();
            if running.contains_key(&id) {
                return Err("Приложение уже запущено".into());
            }
            let child = cmd
                .spawn()
                .map_err(|e| format!("Не удалось запустить: {e}"))?;
            let pid = child.id();
            running.insert(
                id.clone(),
                RunningProc {
                    kind: RunningKind::Child(child),
                    pid,
                    started: Instant::now(),
                },
            );
            drop(running);
            watch_process(app.clone(), id.clone());
            true
        }
    };

    let updated = bump_stats(&state, &id)?;

    Ok(LaunchResult {
        tracked,
        message: if tracked {
            "Запущено".into()
        } else {
            "Открыто".into()
        },
        entry: updated,
    })
}

#[tauri::command]
fn stop_entry(state: State<AppState>, id: String) -> Result<bool, String> {
    let mut running = state.running.lock().unwrap();
    match running.get_mut(&id) {
        Some(proc) => match &mut proc.kind {
            RunningKind::Child(child) => {
                child
                    .kill()
                    .map_err(|e| format!("Не удалось остановить: {e}"))?;
                Ok(true)
            }
            RunningKind::Elevated(_) => Err(
                "Приложение запущено от администратора — остановить его из Хаба нельзя"
                    .into(),
            ),
        },
        None => Ok(false),
    }
}

#[tauri::command]
fn running_ids(state: State<AppState>) -> Vec<String> {
    state.running.lock().unwrap().keys().cloned().collect()
}

#[tauri::command]
fn process_stats(state: State<AppState>) -> Vec<ProcStat> {
    let pids: Vec<Pid> = {
        let running = state.running.lock().unwrap();
        running
            .values()
            .map(|proc| Pid::from_u32(proc.pid))
            .collect()
    };

    if pids.is_empty() {
        return Vec::new();
    }

    let mut sys = state.sys.lock().unwrap();
    sys.refresh_processes(ProcessesToUpdate::Some(&pids), true);

    let running = state.running.lock().unwrap();
    running
        .iter()
        .map(|(id, proc)| {
            let pid = Pid::from_u32(proc.pid);
            let (cpu, memory) = sys
                .process(pid)
                .map(|process| (process.cpu_usage(), process.memory()))
                .unwrap_or((0.0, 0));
            ProcStat {
                id: id.clone(),
                pid: proc.pid,
                cpu,
                memory,
                uptime: proc.started.elapsed().as_secs(),
            }
        })
        .collect()
}

#[tauri::command]
fn save_status(state: State<AppState>, mut status: Status) -> Result<Vec<Status>, String> {
    status.name = status.name.trim().to_string();
    if status.name.is_empty() {
        return Err("Название статуса не может быть пустым".into());
    }
    if status.color.trim().is_empty() {
        status.color = "#8b909a".into();
    }

    let mut store = state.store.lock().unwrap();
    if status.id.is_empty() {
        status.id = uuid::Uuid::new_v4().to_string();
        store.statuses.push(status);
    } else if let Some(existing) = store.statuses.iter_mut().find(|s| s.id == status.id) {
        *existing = status;
    } else {
        return Err("Статус не найден".into());
    }
    persist(&state, &store)?;
    Ok(store.statuses.clone())
}

#[tauri::command]
fn delete_status(state: State<AppState>, id: String) -> Result<Store, String> {
    let mut store = state.store.lock().unwrap();
    if store.statuses.len() <= 1 {
        return Err("Нельзя удалить последний статус".into());
    }
    store.statuses.retain(|s| s.id != id);
    let fallback = store
        .statuses
        .first()
        .map(|s| s.id.clone())
        .unwrap_or_default();
    for entry in store.entries.iter_mut() {
        if entry.status_id == id || entry.status_id.is_empty() {
            entry.status_id = fallback.clone();
        }
    }
    persist(&state, &store)?;
    Ok(store.clone())
}

#[tauri::command]
fn move_status(state: State<AppState>, id: String, delta: i32) -> Result<Vec<Status>, String> {
    let mut store = state.store.lock().unwrap();
    let Some(index) = store.statuses.iter().position(|s| s.id == id) else {
        return Err("Статус не найден".into());
    };
    let target = index as i32 + delta;
    if target >= 0 && (target as usize) < store.statuses.len() {
        store.statuses.swap(index, target as usize);
        persist(&state, &store)?;
    }
    Ok(store.statuses.clone())
}

#[tauri::command]
fn save_group(state: State<AppState>, mut group: Group) -> Result<Vec<Group>, String> {
    group.name = group.name.trim().to_string();
    if group.name.is_empty() {
        return Err("Название группы не может быть пустым".into());
    }
    if group.color.trim().is_empty() {
        group.color = "#6c8cff".into();
    }

    let mut store = state.store.lock().unwrap();
    if group.id.is_empty() {
        group.id = uuid::Uuid::new_v4().to_string();
        store.groups.push(group);
    } else if let Some(existing) = store.groups.iter_mut().find(|g| g.id == group.id) {
        *existing = group;
    } else {
        return Err("Группа не найдена".into());
    }
    persist(&state, &store)?;
    Ok(store.groups.clone())
}

#[tauri::command]
fn delete_group(state: State<AppState>, id: String) -> Result<Store, String> {
    let mut store = state.store.lock().unwrap();
    store.groups.retain(|group| group.id != id);
    for entry in store.entries.iter_mut() {
        if entry.group_id == id {
            entry.group_id.clear();
        }
    }
    persist(&state, &store)?;
    Ok(store.clone())
}

#[tauri::command]
fn move_group(state: State<AppState>, id: String, delta: i32) -> Result<Vec<Group>, String> {
    let mut store = state.store.lock().unwrap();
    let Some(index) = store.groups.iter().position(|group| group.id == id) else {
        return Err("Группа не найдена".into());
    };
    let target = index as i32 + delta;
    if target >= 0 && (target as usize) < store.groups.len() {
        store.groups.swap(index, target as usize);
        persist(&state, &store)?;
    }
    Ok(store.groups.clone())
}

#[tauri::command]
fn save_template(
    state: State<AppState>,
    mut template: Template,
) -> Result<Vec<Template>, String> {
    template.name = template.name.trim().to_string();
    if template.name.is_empty() {
        return Err("Укажите название шаблона".into());
    }
    if template.kind.is_empty() {
        template.kind = "app".into();
    }

    let mut store = state.store.lock().unwrap();
    if template.id.is_empty() {
        template.id = uuid::Uuid::new_v4().to_string();
        store.templates.push(template);
    } else if let Some(existing) = store
        .templates
        .iter_mut()
        .find(|item| item.id == template.id)
    {
        *existing = template;
    } else {
        return Err("Шаблон не найден".into());
    }
    persist(&state, &store)?;
    Ok(store.templates.clone())
}

#[tauri::command]
fn delete_template(state: State<AppState>, id: String) -> Result<Vec<Template>, String> {
    let mut store = state.store.lock().unwrap();
    store.templates.retain(|template| template.id != id);
    persist(&state, &store)?;
    Ok(store.templates.clone())
}

#[tauri::command]
fn save_subject(
    state: State<AppState>,
    mut subject: Subject,
) -> Result<Subject, String> {
    subject.name = subject.name.trim().to_string();
    if subject.name.is_empty() {
        return Err("Укажите название предмета".into());
    }
    if subject.color.trim().is_empty() {
        subject.color = "#6c8cff".into();
    }

    if subject.folder.trim().is_empty() {
        subject.folder.clear();
    } else {
        let clean = safe_folder_name(&subject.folder)
            .ok_or_else(|| "Недопустимое имя папки".to_string())?;
        let root = storage_root(&state);
        fs::create_dir_all(root.join(&clean))
            .map_err(|e| format!("Не удалось создать папку предмета: {e}"))?;
        subject.folder = clean;
    }

    let timestamp = now();
    let mut store = state.store.lock().unwrap();
    if subject.id.is_empty() {
        subject.id = uuid::Uuid::new_v4().to_string();
        subject.created_at = timestamp;
        store.subjects.push(subject.clone());
    } else if let Some(existing) = store
        .subjects
        .iter_mut()
        .find(|item| item.id == subject.id)
    {
        subject.created_at = existing.created_at.clone();
        *existing = subject.clone();
    } else {
        return Err("Предмет не найден".into());
    }

    persist(&state, &store)?;
    Ok(subject)
}

#[tauri::command]
fn delete_subject(state: State<AppState>, id: String) -> Result<Store, String> {
    let mut store = state.store.lock().unwrap();
    store.subjects.retain(|subject| subject.id != id);
    store.tasks.retain(|task| task.subject_id != id);
    persist(&state, &store)?;
    Ok(store.clone())
}

#[tauri::command]
fn save_task(state: State<AppState>, mut task: Task) -> Result<Task, String> {
    task.text = task.text.trim().to_string();
    if task.text.is_empty() {
        return Err("Задача не может быть пустой".into());
    }

    let mut store = state.store.lock().unwrap();
    if task.id.is_empty() {
        task.id = uuid::Uuid::new_v4().to_string();
        task.created_at = now();
        task.done = false;
        store.tasks.push(task.clone());
    } else if let Some(existing) = store.tasks.iter_mut().find(|t| t.id == task.id) {
        *existing = task.clone();
    } else {
        return Err("Задача не найдена".into());
    }
    persist(&state, &store)?;
    Ok(task)
}

#[tauri::command]
fn delete_task(state: State<AppState>, id: String) -> Result<(), String> {
    let mut store = state.store.lock().unwrap();
    store.tasks.retain(|t| t.id != id);
    persist(&state, &store)
}

#[tauri::command]
fn open_in_explorer(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Err(format!("Путь не найден: {path}"));
    }

    if p.is_file() {
        #[cfg(windows)]
        {
            let mut cmd = Command::new("explorer");
            cmd.raw_arg(format!("/select,\"{}\"", p.display()));
            cmd.spawn()
                .map_err(|e| format!("Не удалось открыть проводник: {e}"))?;
            return Ok(());
        }
        #[cfg(not(windows))]
        {
            if let Some(parent) = p.parent() {
                Command::new("explorer")
                    .arg(parent)
                    .spawn()
                    .map_err(|e| format!("Не удалось открыть проводник: {e}"))?;
            }
            return Ok(());
        }
    }

    Command::new("explorer")
        .arg(&p)
        .spawn()
        .map_err(|e| format!("Не удалось открыть проводник: {e}"))?;
    Ok(())
}

#[tauri::command]
fn open_terminal(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Err(format!("Путь не найден: {path}"));
    }
    let dir = if p.is_dir() {
        p
    } else {
        p.parent()
            .map(|parent| parent.to_path_buf())
            .ok_or_else(|| "Не удалось определить папку".to_string())?
    };

    let mut terminal = Command::new("wt.exe");
    terminal.arg("-d").arg(&dir);
    if terminal.spawn().is_ok() {
        return Ok(());
    }

    Command::new("powershell.exe")
        .arg("-NoExit")
        .current_dir(&dir)
        .spawn()
        .map_err(|e| format!("Не удалось открыть терминал: {e}"))?;
    Ok(())
}

#[tauri::command]
fn reveal_data(state: State<AppState>) -> Result<(), String> {
    if let Some(parent) = state.path.parent() {
        Command::new("explorer")
            .arg(parent)
            .spawn()
            .map_err(|e| format!("Не удалось открыть проводник: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn data_path(state: State<AppState>) -> String {
    state.path.to_string_lossy().to_string()
}

#[tauri::command]
fn app_config() -> AppConfigInfo {
    app_config_info()
}

#[tauri::command]
fn set_data_dir(
    state: State<AppState>,
    path: String,
) -> Result<AppConfigInfo, String> {
    let raw = path.trim().to_string();
    if raw.is_empty() {
        return Err("Укажите папку для данных".into());
    }

    let resolved = PathBuf::from(expand_env(&raw));
    fs::create_dir_all(&resolved)
        .map_err(|e| format!("Не удалось создать папку данных: {e}"))?;

    let destination = resolved.join("data.json");
    if !destination.exists() && state.path.exists() {
        fs::copy(&state.path, &destination)
            .map_err(|e| format!("Не удалось перенести базу: {e}"))?;
        let backup = state.path.with_extension("json.bak");
        if backup.exists() {
            let _ = fs::copy(&backup, resolved.join("data.json.bak"));
        }
    }

    let mut config = load_config();
    config.data_dir = raw;
    save_config(&config)?;
    Ok(app_config_info())
}

#[tauri::command]
fn reset_data_dir() -> Result<AppConfigInfo, String> {
    let mut config = load_config();
    config.data_dir.clear();
    save_config(&config)?;
    Ok(app_config_info())
}

#[tauri::command]
fn set_update_repo(
    repo: String,
) -> Result<AppConfigInfo, String> {
    let value = repo.trim().to_string();
    if !value.is_empty() {
        let parts: Vec<&str> = value.split('/').collect();
        if parts.len() != 2
            || parts[0].is_empty()
            || parts[1].is_empty()
            || parts.iter().any(|part| part.contains(char::is_whitespace))
        {
            return Err("Укажите репозиторий в формате owner/repo".into());
        }
    }

    let mut config = load_config();
    config.update_repo = value;
    save_config(&config)?;
    Ok(app_config_info())
}

fn version_parts(value: &str) -> Vec<u64> {
    value
        .trim()
        .trim_start_matches(['v', 'V'])
        .split(|ch: char| !ch.is_ascii_digit())
        .filter(|part| !part.is_empty())
        .take(3)
        .map(|part| part.parse::<u64>().unwrap_or(0))
        .collect()
}

fn version_is_newer(remote: &str, current: &str) -> bool {
    let mut remote_parts = version_parts(remote);
    let mut current_parts = version_parts(current);
    while remote_parts.len() < 3 {
        remote_parts.push(0);
    }
    while current_parts.len() < 3 {
        current_parts.push(0);
    }
    remote_parts > current_parts
}

#[tauri::command]
fn check_update() -> Result<UpdateInfo, String> {
    let config = load_config();
    let repo = config.update_repo.trim().to_string();
    if repo.is_empty() {
        return Err(
            "Сначала укажите GitHub-репозиторий в настройках".into(),
        );
    }

    let endpoint = format!("https://api.github.com/repos/{repo}/releases/latest");
    let response = ureq::get(&endpoint)
        .set("User-Agent", "Hub-Launcher")
        .set("Accept", "application/vnd.github+json")
        .call()
        .map_err(|error| match error {
            ureq::Error::Status(404, _) => {
                "В репозитории нет опубликованных релизов".to_string()
            }
            ureq::Error::Status(403, _) => {
                "GitHub временно ограничил запросы, попробуйте позже".to_string()
            }
            other => format!("Не удалось проверить обновления: {other}"),
        })?;

    let payload: serde_json::Value = response
        .into_json()
        .map_err(|error| format!("Некорректный ответ GitHub: {error}"))?;

    let version = payload
        .get("tag_name")
        .and_then(|value| value.as_str())
        .unwrap_or("")
        .to_string();
    if version.is_empty() {
        return Err("В релизе нет тега версии".into());
    }

    let notes = payload
        .get("body")
        .and_then(|value| value.as_str())
        .unwrap_or("")
        .to_string();

    let mut url: Option<String> = None;
    let mut sha_url: Option<String> = None;
    let mut size = 0u64;
    let mut has_hub_exe = false;

    if let Some(assets) = payload.get("assets").and_then(|value| value.as_array()) {
        for asset in assets {
            let name = asset
                .get("name")
                .and_then(|value| value.as_str())
                .unwrap_or("")
                .to_lowercase();
            let download = asset
                .get("browser_download_url")
                .and_then(|value| value.as_str())
                .map(|value| value.to_string());
            let asset_size = asset
                .get("size")
                .and_then(|value| value.as_u64())
                .unwrap_or(0);

            if name.ends_with(".sha256") && download.is_some() {
                sha_url = download;
                continue;
            }

            if name.ends_with(".exe") {
                if name == "hub.exe" {
                    url = download;
                    size = asset_size;
                    has_hub_exe = true;
                } else if url.is_none() && !has_hub_exe {
                    url = download;
                    size = asset_size;
                }
            }
        }
    }

    let current = env!("CARGO_PKG_VERSION").to_string();

    Ok(UpdateInfo {
        available: version_is_newer(&version, &current),
        current_version: current,
        version,
        notes,
        url,
        sha_url,
        size,
    })
}

#[tauri::command]
fn download_update(
    url: String,
    sha_url: Option<String>,
    size: u64,
) -> Result<String, String> {
    if !url.starts_with("https://") {
        return Err("Ссылка обновления должна использовать HTTPS".into());
    }

    let exe = std::env::current_exe()
        .map_err(|error| format!("Не удалось найти exe: {error}"))?;
    let directory = exe
        .parent()
        .ok_or_else(|| "Не удалось определить папку программы".to_string())?
        .to_path_buf();
    let temporary = directory.join("Hub.update.exe");

    let response = ureq::get(&url)
        .set("User-Agent", "Hub-Launcher")
        .call()
        .map_err(|error| format!("Не удалось скачать обновление: {error}"))?;

    let mut reader = response.into_reader();
    let mut file = fs::File::create(&temporary)
        .map_err(|error| format!("Не удалось создать файл обновления: {error}"))?;
    let downloaded = std::io::copy(&mut reader, &mut file)
        .map_err(|error| format!("Не удалось записать обновление: {error}"))?;
    drop(file);

    if size > 0 && downloaded != size {
        let _ = fs::remove_file(&temporary);
        return Err(format!(
            "Размер обновления не совпал: ожидалось {size}, получено {downloaded}"
        ));
    }

    if let Some(sha_url) = sha_url {
        if sha_url.starts_with("https://") {
            let expected = ureq::get(&sha_url)
                .set("User-Agent", "Hub-Launcher")
                .call()
                .map_err(|error| {
                    format!("Не удалось скачать контрольную сумму: {error}")
                })?
                .into_string()
                .map_err(|error| format!("Не удалось прочитать сумму: {error}"))?;
            let expected = expected
                .split_whitespace()
                .next()
                .unwrap_or("")
                .to_lowercase();
            let bytes = fs::read(&temporary)
                .map_err(|error| format!("Не удалось прочитать обновление: {error}"))?;
            let mut hasher = Sha256::new();
            hasher.update(&bytes);
            let actual = format!("{:x}", hasher.finalize());
            if !expected.is_empty() && expected != actual {
                let _ = fs::remove_file(&temporary);
                return Err("Контрольная сумма обновления не совпала".into());
            }
        }
    }

    let script_path = directory.join("Hub.update.cmd");
    let pid = std::process::id();
    let script = format!(
        concat!(
            "@echo off\r\n",
            "setlocal\r\n",
            "set \"DIR=%~dp0\"\r\n",
            ":wait\r\n",
            "tasklist /FI \"PID eq {pid}\" 2>nul | find \"{pid}\" >nul\r\n",
            "if not errorlevel 1 (\r\n",
            "  timeout /t 1 /nobreak >nul\r\n",
            "  goto wait\r\n",
            ")\r\n",
            "if exist \"%DIR%Hub.old.exe\" del /f /q \"%DIR%Hub.old.exe\" >nul\r\n",
            "move /y \"%DIR%Hub.exe\" \"%DIR%Hub.old.exe\" >nul\r\n",
            "move /y \"%DIR%Hub.update.exe\" \"%DIR%Hub.exe\" >nul\r\n",
            "if not exist \"%DIR%Hub.exe\" move /y \"%DIR%Hub.old.exe\" \"%DIR%Hub.exe\" >nul\r\n",
            "start \"\" \"%DIR%Hub.exe\"\r\n",
            "del /f /q \"%~f0\"\r\n"
        ),
        pid = pid
    );
    fs::write(&script_path, script)
        .map_err(|error| format!("Не удалось подготовить установку: {error}"))?;

    Ok(script_path.to_string_lossy().to_string())
}

#[tauri::command]
fn apply_update(app: AppHandle) -> Result<(), String> {
    let exe = std::env::current_exe()
        .map_err(|error| format!("Не удалось найти exe: {error}"))?;
    let script = exe
        .parent()
        .map(|directory| directory.join("Hub.update.cmd"))
        .ok_or_else(|| "Не удалось определить папку программы".to_string())?;

    if !script.exists() {
        return Err("Обновление ещё не скачано".into());
    }

    let mut command = Command::new("cmd");
    command.arg("/C").arg(&script);
    #[cfg(windows)]
    {
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
        .spawn()
        .map_err(|error| format!("Не удалось запустить установку: {error}"))?;

    app.exit(0);
    Ok(())
}

#[tauri::command]
fn yandex_status() -> YandexStatus {
    let info = app_config_info();
    let data_dir = PathBuf::from(&info.data_dir);

    let mut running = false;
    let system = System::new_all();
    for process in system.processes().values() {
        let name = process.name().to_string_lossy().to_lowercase();
        if name.contains("yandexdisk") || name.contains("yandex.disk") {
            running = true;
            break;
        }
    }

    let mut conflicts = Vec::new();
    if let Ok(entries) = fs::read_dir(&data_dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let lower = name.to_lowercase();
            if lower.ends_with(".json")
                && (lower.contains("conflict")
                    || lower.contains("конфликт")
                    || lower.contains("копия"))
            {
                conflicts.push(name);
            }
        }
    }
    conflicts.sort();
    conflicts.truncate(30);

    let last_modified = fs::metadata(&info.data_path)
        .and_then(|meta| meta.modified())
        .ok()
        .map(|time| {
            let utc: chrono::DateTime<chrono::Utc> = time.into();
            utc.with_timezone(&chrono::Local).to_rfc3339()
        });

    YandexStatus {
        running,
        cloud: info.cloud,
        data_dir: info.data_dir,
        conflicts,
        last_modified,
    }
}

#[tauri::command]
fn share_app(destination: String) -> Result<String, String> {
    let folder = PathBuf::from(expand_env(destination.trim()));
    if folder.as_os_str().is_empty() {
        return Err("Выберите папку для копии".into());
    }
    fs::create_dir_all(&folder)
        .map_err(|e| format!("Не удалось создать папку: {e}"))?;

    let source = std::env::current_exe()
        .map_err(|e| format!("Не удалось найти exe: {e}"))?;
    let target = folder.join("Hub.exe");
    if let (Ok(source_abs), Ok(folder_abs)) = (source.canonicalize(), folder.canonicalize()) {
        if source_abs == folder_abs.join("Hub.exe") {
            return Err("Это папка с текущей программой".into());
        }
    }

    fs::copy(&source, &target)
        .map_err(|e| format!("Не удалось скопировать программу: {e}"))?;

    let readme = concat!(
        "Хаб — портативный лаунчер приложений и папок.\r\n",
        "Запустите Hub.exe. Данные будут храниться рядом в data.json.\r\n",
        "При первом запуске создастся чистая база без записей.\r\n",
        "Хранилище по умолчанию — папка YandexDisk\\Hub, её можно изменить в настройках.\r\n"
    );
    let _ = fs::write(folder.join("README.txt"), readme);

    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
fn restart_app(app: AppHandle) {
    app.restart();
}

#[tauri::command]
fn backup_store(state: State<AppState>) -> Result<String, String> {
    let store = state.store.lock().unwrap().clone();
    persist(&state, &store)?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let dest = state.path.with_file_name(format!("data-backup-{stamp}.json"));
    fs::copy(&state.path, &dest).map_err(|e| format!("Не удалось создать копию: {e}"))?;
    Ok(dest.to_string_lossy().to_string())
}

// ───────────────────────────── Контекстное меню Windows ─────────────────────────────

const CONTEXT_MENU_LABEL: &str = "Добавить в Хаб";

fn current_exe_path() -> Result<String, String> {
    std::env::current_exe()
        .map(|path| path.to_string_lossy().to_string())
        .map_err(|e| format!("Не удалось определить путь приложения: {e}"))
}

fn context_menu_key(class: &str) -> String {
    format!("Software\\Classes\\{class}\\shell\\AddToHub")
}

fn context_menu_classes() -> [&'static str; 5] {
    [
        "exefile",
        "Directory",
        "SystemFileAssociations\\.bat",
        "SystemFileAssociations\\.cmd",
        "SystemFileAssociations\\.ps1",
    ]
}

fn context_menu_install_all() -> Result<(), String> {
    let exe = current_exe_path()?;
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);

    for class in context_menu_classes() {
        let (key, _) = hkcu
            .create_subkey(context_menu_key(class))
            .map_err(|e| format!("Не удалось записать контекстное меню: {e}"))?;
        key.set_value("", &CONTEXT_MENU_LABEL)
            .map_err(|e| format!("Не удалось записать контекстное меню: {e}"))?;
        key.set_value("Icon", &exe)
            .map_err(|e| format!("Не удалось записать иконку меню: {e}"))?;
        let (command, _) = key
            .create_subkey("command")
            .map_err(|e| format!("Не удалось записать команду меню: {e}"))?;
        command
            .set_value("", &format!("\"{exe}\" --add \"%1\""))
            .map_err(|e| format!("Не удалось записать команду меню: {e}"))?;
    }

    Ok(())
}

fn context_menu_remove_all() {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    for class in context_menu_classes() {
        let _ = hkcu.delete_subkey_all(context_menu_key(class));
    }
}

fn context_menu_installed() -> bool {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    hkcu.open_subkey(format!(
        "{}\\command",
        context_menu_key("exefile")
    ))
    .is_ok()
}

#[tauri::command]
fn context_menu_status() -> bool {
    context_menu_installed()
}

#[tauri::command]
fn set_context_menu(enabled: bool) -> Result<bool, String> {
    if enabled {
        context_menu_install_all()?;
    } else {
        context_menu_remove_all();
    }
    Ok(context_menu_installed())
}

#[tauri::command]
fn set_accent(state: State<AppState>, accent: String) -> Result<String, String> {
    let value = accent.trim().to_lowercase();
    let valid = value.len() == 7
        && value.starts_with('#')
        && value[1..].chars().all(|ch| ch.is_ascii_hexdigit());
    if !valid {
        return Err("Некорректный цвет акцента".into());
    }

    let mut store = state.store.lock().unwrap();
    store.accent = value.clone();
    persist(&state, &store)?;
    Ok(value)
}

#[tauri::command]
fn set_theme(state: State<AppState>, theme: String) -> Result<String, String> {
    let value = theme.trim().to_lowercase();
    if !matches!(value.as_str(), "dark" | "light" | "system") {
        return Err("Неизвестная тема".into());
    }

    let mut store = state.store.lock().unwrap();
    store.theme = value.clone();
    persist(&state, &store)?;
    Ok(value)
}

#[tauri::command]
fn set_window_theme(app: AppHandle, theme: String) -> Result<(), String> {
    let Some(window) = app.get_webview_window("main") else {
        return Err("Окно не найдено".into());
    };
    let light = theme == "light";
    let value = if light {
        tauri::Theme::Light
    } else {
        tauri::Theme::Dark
    };
    window
        .set_theme(Some(value))
        .map_err(|e| format!("Не удалось применить тему окна: {e}"))?;

    #[cfg(windows)]
    {
        use windows::Win32::Graphics::Dwm::{
            DwmSetWindowAttribute, DWMWA_CAPTION_COLOR,
            DWMWA_TEXT_COLOR, DWMWA_USE_IMMERSIVE_DARK_MODE,
        };

        let hwnd = window
            .hwnd()
            .map_err(|e| format!("Не удалось получить окно: {e}"))?;
        let dark: i32 = if light { 0 } else { 1 };
        let caption: u32 = if light { 0x00F9F5F3 } else { 0x000D0B0A };
        let text: u32 = if light { 0x00221A16 } else { 0x00EFEBE9 };

        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_USE_IMMERSIVE_DARK_MODE,
                &dark as *const _ as *const _,
                std::mem::size_of::<i32>() as u32,
            );
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_CAPTION_COLOR,
                &caption as *const _ as *const _,
                std::mem::size_of::<u32>() as u32,
            );
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_TEXT_COLOR,
                &text as *const _ as *const _,
                std::mem::size_of::<u32>() as u32,
            );
        }
    }

    Ok(())
}

// ───────────────────────────── Аргументы запуска ─────────────────────────────

fn find_add_arg(args: &[String]) -> Option<String> {
    let mut index = 0;
    while index < args.len() {
        let arg = &args[index];
        if arg == "--add" {
            return args.get(index + 1).cloned();
        }
        if let Some(value) = arg.strip_prefix("--add=") {
            if !value.is_empty() {
                return Some(value.to_string());
            }
        }
        index += 1;
    }
    None
}

#[tauri::command]
fn startup_path() -> Option<String> {
    find_add_arg(&std::env::args().collect::<Vec<_>>())
}

#[tauri::command]
fn inspect_path(path: String) -> PathInfo {
    let target = PathBuf::from(&path);
    let exists = target.exists();
    let kind = if target.is_dir() { "folder" } else { "app" };
    let name = target
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or(&path)
        .to_string();

    PathInfo {
        path,
        name,
        kind: kind.to_string(),
        exists,
    }
}

// ───────────────────────────── Хранилище ─────────────────────────────

fn default_storage_root() -> PathBuf {
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let yandex = PathBuf::from(&profile).join("YandexDisk");
        if yandex.is_dir() {
            return yandex.join("Hub");
        }
        return PathBuf::from(&profile).join("HubStorage");
    }

    std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(|dir| dir.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
        .join("storage")
}

fn storage_root(state: &AppState) -> PathBuf {
    let configured = state.store.lock().unwrap().storage_root.clone();
    if configured.trim().is_empty() {
        default_storage_root()
    } else {
        PathBuf::from(configured)
    }
}

fn dir_stats(path: &Path) -> (usize, u64) {
    let mut files = 0usize;
    let mut bytes = 0u64;

    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let Ok(file_type) = entry.file_type() else {
                continue;
            };
            if file_type.is_dir() {
                let (nested_files, nested_bytes) = dir_stats(&entry.path());
                files += nested_files;
                bytes += nested_bytes;
            } else if file_type.is_file() {
                if let Ok(metadata) = entry.metadata() {
                    files += 1;
                    bytes += metadata.len();
                }
            }
        }
    }

    (files, bytes)
}

fn storage_file(path: &Path, root: &Path) -> Option<StorageFile> {
    let metadata = fs::metadata(path).ok()?;
    if !metadata.is_file() {
        return None;
    }

    let name = path.file_name()?.to_str()?.to_string();
    let folder = path
        .parent()
        .and_then(|parent| parent.strip_prefix(root).ok())
        .map(|parent| parent.to_string_lossy().to_string())
        .unwrap_or_default();
    let modified = metadata
        .modified()
        .ok()
        .map(|time| {
            let utc: chrono::DateTime<chrono::Utc> = time.into();
            utc.with_timezone(&chrono::Local).to_rfc3339()
        })
        .unwrap_or_default();
    let ext = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_lowercase();

    Some(StorageFile {
        name,
        path: path.to_string_lossy().to_string(),
        folder,
        size: metadata.len(),
        modified,
        ext,
    })
}

fn collect_files_recursive(dir: &Path, root: &Path, out: &mut Vec<StorageFile>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_dir() {
            collect_files_recursive(&path, root, out);
        } else if file_type.is_file() {
            if let Some(file) = storage_file(&path, root) {
                out.push(file);
            }
        }
    }
}

fn collect_files_top(dir: &Path, root: &Path, out: &mut Vec<StorageFile>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_file() {
            if let Some(file) = storage_file(&path, root) {
                out.push(file);
            }
        }
    }
}

fn safe_folder_name(name: &str) -> Option<String> {
    let trimmed = name.trim();
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || trimmed.chars().any(|ch| {
            matches!(ch, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        })
    {
        return None;
    }
    Some(trimmed.to_string())
}

fn storage_subdir(root: &Path, name: &str) -> Result<PathBuf, String> {
    let clean = safe_folder_name(name).ok_or_else(|| "Недопустимое имя папки".to_string())?;
    Ok(root.join(clean))
}

fn unique_path(dir: &Path, name: &str) -> PathBuf {
    let candidate = dir.join(name);
    if !candidate.exists() {
        return candidate;
    }

    let path = Path::new(name);
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or(name);
    let extension = path.extension().and_then(|value| value.to_str());

    for index in 1..10_000 {
        let filename = match extension {
            Some(ext) => format!("{stem} ({index}).{ext}"),
            None => format!("{stem} ({index})"),
        };
        let next = dir.join(filename);
        if !next.exists() {
            return next;
        }
    }

    dir.join(format!("{stem}-{}", chrono::Local::now().timestamp()))
}

fn copy_dir_recursive(src: &Path, dest: &Path) -> std::io::Result<usize> {
    fs::create_dir_all(dest)?;
    let mut copied = 0usize;

    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        let target = dest.join(entry.file_name());
        if file_type.is_dir() {
            copied += copy_dir_recursive(&entry.path(), &target)?;
        } else if file_type.is_file() {
            fs::copy(entry.path(), target)?;
            copied += 1;
        }
    }

    Ok(copied)
}

fn storage_info_for(root: &Path) -> Result<StorageInfo, String> {
    fs::create_dir_all(root)
        .map_err(|e| format!("Не удалось создать папку хранилища: {e}"))?;
    let (files, total_bytes) = dir_stats(root);

    let disks = Disks::new_with_refreshed_list();
    let best_disk = disks
        .list()
        .iter()
        .filter(|disk| root.starts_with(disk.mount_point()))
        .max_by_key(|disk| disk.mount_point().as_os_str().len());
    let free_bytes = best_disk
        .map(|disk| disk.available_space())
        .unwrap_or(0);

    let yandex = root
        .to_string_lossy()
        .to_lowercase()
        .contains("yandexdisk");

    Ok(StorageInfo {
        root: root.to_string_lossy().to_string(),
        exists: root.exists(),
        files,
        total_bytes,
        free_bytes,
        yandex,
    })
}

#[tauri::command]
fn storage_info(state: State<AppState>) -> Result<StorageInfo, String> {
    storage_info_for(&storage_root(&state))
}

#[tauri::command]
fn storage_set_root(state: State<AppState>, path: String) -> Result<StorageInfo, String> {
    let target = PathBuf::from(path.trim());
    if target.as_os_str().is_empty() {
        return Err("Укажите папку хранилища".into());
    }
    fs::create_dir_all(&target)
        .map_err(|e| format!("Не удалось создать папку: {e}"))?;
    {
        let mut store = state.store.lock().unwrap();
        store.storage_root = target.to_string_lossy().to_string();
        persist(&state, &store)?;
    }
    storage_info_for(&target)
}

#[tauri::command]
fn storage_folders(state: State<AppState>) -> Result<Vec<StorageFolder>, String> {
    let root = storage_root(&state);
    fs::create_dir_all(&root)
        .map_err(|e| format!("Не удалось создать папку хранилища: {e}"))?;

    let mut folders = Vec::new();
    if let Ok(entries) = fs::read_dir(&root) {
        for entry in entries.flatten() {
            let Ok(file_type) = entry.file_type() else {
                continue;
            };
            if !file_type.is_dir() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue;
            }
            let (files, total_bytes) = dir_stats(&entry.path());
            folders.push(StorageFolder {
                name,
                files,
                total_bytes,
            });
        }
    }
    folders.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(folders)
}

fn list_storage_files(
    root: &Path,
    folder: Option<&str>,
) -> Result<Vec<StorageFile>, String> {
    let mut files = Vec::new();
    match folder {
        None => collect_files_recursive(root, root, &mut files),
        Some("") => collect_files_top(root, root, &mut files),
        Some(name) => {
            let dir = storage_subdir(root, name)?;
            if !dir.is_dir() {
                return Err(format!("Папка не найдена: {name}"));
            }
            collect_files_top(&dir, root, &mut files);
        }
    }

    files.sort_by(|a, b| {
        b.modified
            .cmp(&a.modified)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(files)
}

#[tauri::command]
fn storage_list(
    state: State<AppState>,
    folder: Option<String>,
) -> Result<Vec<StorageFile>, String> {
    let root = storage_root(&state);
    fs::create_dir_all(&root)
        .map_err(|e| format!("Не удалось создать папку хранилища: {e}"))?;
    list_storage_files(&root, folder.as_deref())
}

fn normalize_text(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn xml_plain_text(xml: &str) -> String {
    let mut output = String::new();
    let mut in_tag = false;

    for ch in xml.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                output.push(' ');
            }
            _ if !in_tag => output.push(ch),
            _ => {}
        }
    }

    output
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
}

fn file_mtime_secs(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}

fn extract_docx_text(path: &Path) -> Option<String> {
    let file = fs::File::open(path).ok()?;
    let mut archive = zip::ZipArchive::new(file).ok()?;
    let mut document = archive.by_name("word/document.xml").ok()?;
    let mut xml = String::new();
    document.read_to_string(&mut xml).ok()?;
    let text = normalize_text(&xml_plain_text(&xml));
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

fn extract_pptx_text(path: &Path) -> Option<String> {
    let file = fs::File::open(path).ok()?;
    let mut archive = zip::ZipArchive::new(file).ok()?;
    let names: Vec<String> = archive
        .file_names()
        .filter(|name| {
            name.starts_with("ppt/slides/slide") && name.ends_with(".xml")
        })
        .map(|name| name.to_string())
        .collect();

    let mut text = String::new();
    for name in names {
        let Ok(mut entry) = archive.by_name(&name) else {
            continue;
        };
        let mut xml = String::new();
        if entry.read_to_string(&mut xml).is_ok() {
            text.push_str(&xml_plain_text(&xml));
            text.push(' ');
        }
    }

    let text = normalize_text(&text);
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

fn extract_text_file(path: &Path) -> Option<String> {
    let metadata = fs::metadata(path).ok()?;
    if metadata.len() > 60 * 1024 * 1024 {
        return None;
    }

    let ext = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_lowercase();

    match ext.as_str() {
        "pdf" => {
            let extracted = std::panic::catch_unwind(
                std::panic::AssertUnwindSafe(|| {
                    pdf_extract::extract_text(path)
                }),
            )
            .ok()?
            .ok()?;
            let text = normalize_text(&extracted);
            if text.is_empty() {
                None
            } else {
                Some(text)
            }
        }
        "docx" => extract_docx_text(path),
        "pptx" => extract_pptx_text(path),
        "txt" | "md" => {
            let text = normalize_text(&fs::read_to_string(path).ok()?);
            if text.is_empty() {
                None
            } else {
                Some(text)
            }
        }
        _ => None,
    }
}

fn cached_text(state: &AppState, path: &Path) -> Option<String> {
    let mtime = file_mtime_secs(path);
    let key = format!("{}|{mtime}", path.display());

    {
        let cache = state.text_cache.lock().unwrap();
        if let Some((_, text)) = cache.get(&key) {
            return Some(text.clone());
        }
    }

    let text = extract_text_file(path)?;
    let mut cache = state.text_cache.lock().unwrap();
    if cache.len() > 120 {
        cache.clear();
    }
    cache.insert(key, (mtime, text.clone()));
    Some(text)
}

fn make_snippet(text: &str, query: &str) -> String {
    let lower = text.to_lowercase();
    let position = lower.find(query).unwrap_or(0);
    let mut start = position.saturating_sub(120);
    while start > 0 && !text.is_char_boundary(start) {
        start -= 1;
    }
    let mut end = (position + query.len() + 180).min(text.len());
    while end < text.len() && !text.is_char_boundary(end) {
        end += 1;
    }

    let mut snippet = text[start..end].to_string();
    if start > 0 {
        snippet.insert_str(0, "… ");
    }
    if end < text.len() {
        snippet.push_str(" …");
    }
    normalize_text(&snippet)
}

#[tauri::command]
fn search_storage(
    state: State<AppState>,
    query: String,
    folder: Option<String>,
) -> Result<Vec<SearchHit>, String> {
    let needle = query.trim().to_lowercase();
    if needle.chars().count() < 2 {
        return Ok(Vec::new());
    }

    let root = storage_root(&state);
    fs::create_dir_all(&root)
        .map_err(|e| format!("Не удалось открыть хранилище: {e}"))?;
    let files = list_storage_files(&root, folder.as_deref())?;

    let mut hits = Vec::new();
    for file in files {
        if !matches!(file.ext.as_str(), "pdf" | "docx" | "pptx" | "txt" | "md") {
            continue;
        }
        let Some(text) = cached_text(&state, Path::new(&file.path)) else {
            continue;
        };
        let lower = text.to_lowercase();
        let matches = lower.match_indices(&needle).count();
        if matches == 0 {
            continue;
        }

        hits.push(SearchHit {
            name: file.name,
            path: file.path,
            folder: file.folder,
            size: file.size,
            modified: file.modified,
            ext: file.ext,
            snippet: make_snippet(&text, &needle),
            matches,
        });
    }

    hits.sort_by(|a, b| {
        b.matches
            .cmp(&a.matches)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    hits.truncate(80);
    Ok(hits)
}

#[tauri::command]
fn storage_import(
    state: State<AppState>,
    folder: Option<String>,
    paths: Vec<String>,
) -> Result<usize, String> {
    let root = storage_root(&state);
    fs::create_dir_all(&root)
        .map_err(|e| format!("Не удалось создать папку хранилища: {e}"))?;

    let target = match folder.as_deref() {
        Some(name) if !name.is_empty() => {
            let dir = storage_subdir(&root, name)?;
            fs::create_dir_all(&dir)
                .map_err(|e| format!("Не удалось создать папку: {e}"))?;
            dir
        }
        _ => root.clone(),
    };

    let root_abs = root.canonicalize().ok();
    let mut copied = 0usize;
    let mut errors = Vec::new();

    for raw in paths {
        let source = PathBuf::from(&raw);
        if !source.exists() {
            errors.push(format!("Не найден файл: {raw}"));
            continue;
        }
        if let (Some(root_abs), Ok(source_abs)) = (&root_abs, source.canonicalize()) {
            if source_abs.starts_with(root_abs) {
                errors.push("Нельзя копировать хранилище внутрь себя".to_string());
                continue;
            }
        }

        let name = source
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("file");
        let destination = unique_path(&target, name);
        let result = if source.is_dir() {
            copy_dir_recursive(&source, &destination)
        } else {
            fs::copy(&source, &destination).map(|_| 1)
        };

        match result {
            Ok(count) => copied += count,
            Err(error) => errors.push(format!("{name}: {error}")),
        }
    }

    if copied == 0 {
        if let Some(error) = errors.first() {
            return Err(error.clone());
        }
    }

    Ok(copied)
}

#[tauri::command]
fn storage_move(
    state: State<AppState>,
    paths: Vec<String>,
    folder: Option<String>,
) -> Result<usize, String> {
    let root = storage_root(&state);
    fs::create_dir_all(&root)
        .map_err(|e| format!("Не удалось открыть хранилище: {e}"))?;

    let target_dir = match folder.as_deref() {
        Some(name) if !name.is_empty() => {
            let dir = storage_subdir(&root, name)?;
            fs::create_dir_all(&dir)
                .map_err(|e| format!("Не удалось создать папку: {e}"))?;
            dir
        }
        _ => root.clone(),
    };

    let root_abs = root
        .canonicalize()
        .map_err(|e| format!("Не удалось открыть хранилище: {e}"))?;
    let target_abs = target_dir
        .canonicalize()
        .map_err(|e| format!("Не удалось открыть папку: {e}"))?;

    let mut moved = 0usize;

    for raw in paths {
        let source = PathBuf::from(&raw);
        if !source.exists() {
            continue;
        }

        let source_abs = source
            .canonicalize()
            .map_err(|e| format!("Не удалось прочитать файл: {e}"))?;
        if !source_abs.starts_with(&root_abs) || source_abs == root_abs {
            return Err("Можно перемещать только файлы внутри хранилища".into());
        }

        let parent_abs = source
            .parent()
            .and_then(|parent| parent.canonicalize().ok());
        if parent_abs.as_deref() == Some(target_abs.as_path()) {
            continue;
        }

        if source.is_dir() && target_abs.starts_with(&source_abs) {
            return Err("Нельзя переместить папку внутрь себя".into());
        }

        let name = source
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("file");
        let destination = unique_path(&target_dir, name);

        match fs::rename(&source, &destination) {
            Ok(_) => moved += 1,
            Err(_) => {
                if source.is_dir() {
                    copy_dir_recursive(&source, &destination)
                        .map_err(|e| format!("Не удалось скопировать папку: {e}"))?;
                    fs::remove_dir_all(&source)
                        .map_err(|e| format!("Не удалось удалить исходную папку: {e}"))?;
                } else {
                    fs::copy(&source, &destination)
                        .map_err(|e| format!("Не удалось скопировать файл: {e}"))?;
                    fs::remove_file(&source)
                        .map_err(|e| format!("Не удалось удалить исходный файл: {e}"))?;
                }
                moved += 1;
            }
        }
    }

    Ok(moved)
}

#[tauri::command]
fn storage_file_data(state: State<AppState>, path: String) -> Result<String, String> {
    let root = storage_root(&state)
        .canonicalize()
        .map_err(|e| format!("Не удалось открыть хранилище: {e}"))?;
    let target = PathBuf::from(&path)
        .canonicalize()
        .map_err(|e| format!("Файл не найден: {e}"))?;

    if !target.starts_with(&root) {
        return Err("Файл находится вне хранилища".into());
    }
    if target
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| !value.eq_ignore_ascii_case("pdf"))
        .unwrap_or(true)
    {
        return Err("Превью поддерживается только для PDF".into());
    }

    let metadata = fs::metadata(&target)
        .map_err(|e| format!("Не удалось прочитать файл: {e}"))?;
    if metadata.len() > 45 * 1024 * 1024 {
        return Err("PDF слишком большой для встроенного превью".into());
    }

    let bytes = fs::read(&target)
        .map_err(|e| format!("Не удалось прочитать файл: {e}"))?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

#[tauri::command]
fn storage_delete(state: State<AppState>, path: String) -> Result<(), String> {
    let root = storage_root(&state)
        .canonicalize()
        .map_err(|e| format!("Не удалось открыть хранилище: {e}"))?;
    let target = PathBuf::from(&path)
        .canonicalize()
        .map_err(|e| format!("Файл не найден: {e}"))?;

    if !target.starts_with(&root) || target == root {
        return Err("Файл находится вне хранилища".into());
    }

    trash::delete(&target).map_err(|e| format!("Не удалось удалить файл: {e}"))?;
    Ok(())
}

#[tauri::command]
fn storage_open(state: State<AppState>, path: String) -> Result<(), String> {
    let root = storage_root(&state)
        .canonicalize()
        .map_err(|e| format!("Не удалось открыть хранилище: {e}"))?;
    let target = PathBuf::from(&path)
        .canonicalize()
        .map_err(|e| format!("Файл не найден: {e}"))?;

    if !target.starts_with(&root) {
        return Err("Файл находится вне хранилища".into());
    }

    Command::new("explorer")
        .arg(&target)
        .spawn()
        .map_err(|e| format!("Не удалось открыть файл: {e}"))?;
    Ok(())
}

#[tauri::command]
fn storage_create_folder(
    state: State<AppState>,
    name: String,
) -> Result<String, String> {
    let root = storage_root(&state);
    fs::create_dir_all(&root)
        .map_err(|e| format!("Не удалось создать папку хранилища: {e}"))?;
    let dir = storage_subdir(&root, &name)?;
    if dir.exists() {
        return Err("Папка уже существует".into());
    }
    fs::create_dir_all(&dir).map_err(|e| format!("Не удалось создать папку: {e}"))?;
    Ok(dir
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or(&name)
        .to_string())
}

#[tauri::command]
fn storage_delete_folder(
    state: State<AppState>,
    name: String,
) -> Result<(), String> {
    let root = storage_root(&state);
    let dir = storage_subdir(&root, &name)?;
    if !dir.is_dir() {
        return Err("Папка не найдена".into());
    }
    let is_empty = fs::read_dir(&dir)
        .map(|mut entries| entries.next().is_none())
        .unwrap_or(false);
    if !is_empty {
        return Err("Папка не пуста — сначала удалите файлы".into());
    }
    fs::remove_dir(&dir).map_err(|e| format!("Не удалось удалить папку: {e}"))?;
    Ok(())
}

// ───────────────────────────── Иконки и превью ─────────────────────────────

#[cfg(windows)]
unsafe fn hbitmap_to_png(bitmap: HBITMAP) -> Result<String, String> {
    let mut info = BITMAP::default();
    let got = GetObjectW(
        HGDIOBJ(bitmap.0),
        std::mem::size_of::<BITMAP>() as i32,
        Some(&mut info as *mut _ as *mut std::ffi::c_void),
    );
    if got == 0 || info.bmWidth <= 0 || info.bmHeight <= 0 {
        let _ = DeleteObject(HGDIOBJ(bitmap.0));
        return Err("Windows вернул пустое изображение".into());
    }

    let width = info.bmWidth as usize;
    let height = info.bmHeight as usize;

    let mut header = BITMAPINFO::default();
    header.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
    header.bmiHeader.biWidth = width as i32;
    header.bmiHeader.biHeight = height as i32;
    header.bmiHeader.biPlanes = 1;
    header.bmiHeader.biBitCount = 32;
    header.bmiHeader.biCompression = BI_RGB.0;

    let mut buffer = vec![0u8; width * height * 4];
    let dc = CreateCompatibleDC(None);
    if dc.0.is_null() {
        let _ = DeleteObject(HGDIOBJ(bitmap.0));
        return Err("Не удалось создать контекст изображения".into());
    }

    let old = SelectObject(dc, HGDIOBJ(bitmap.0));
    let lines = GetDIBits(
        dc,
        bitmap,
        0,
        height as u32,
        Some(buffer.as_mut_ptr() as *mut std::ffi::c_void),
        &mut header,
        DIB_RGB_COLORS,
    );
    SelectObject(dc, old);
    let _ = DeleteDC(dc);
    let _ = DeleteObject(HGDIOBJ(bitmap.0));

    if lines == 0 {
        return Err("Не удалось прочитать изображение".into());
    }

    let has_alpha = buffer.chunks_exact(4).any(|pixel| pixel[3] > 0);
    let mut rgba = vec![0u8; buffer.len()];
    let width4 = width * 4;
    for y in 0..height {
        let src_offset = (height - 1 - y) * width4;
        let dst_offset = y * width4;
        for x in 0..width {
            let s = src_offset + x * 4;
            let d = dst_offset + x * 4;
            rgba[d] = buffer[s + 2];
            rgba[d + 1] = buffer[s + 1];
            rgba[d + 2] = buffer[s];
            rgba[d + 3] = if has_alpha { buffer[s + 3] } else { 255 };
        }
    }

    let image = RgbaImage::from_raw(width as u32, height as u32, rgba)
        .ok_or_else(|| "Не удалось собрать изображение".to_string())?;
    let mut png = Vec::new();
    image
        .write_to(&mut Cursor::new(&mut png), ImageFormat::Png)
        .map_err(|e| format!("Не удалось сохранить изображение: {e}"))?;

    Ok(format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(png)
    ))
}

#[cfg(windows)]
unsafe fn extract_shell_image_inner(
    path: &Path,
    size: u32,
    thumbnail: bool,
) -> Result<String, String> {
    let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    if hr.is_err() {
        return Err("Не удалось инициализировать Windows Shell".into());
    }

    let result = (|| -> Result<String, String> {
        let factory: IShellItemImageFactory = SHCreateItemFromParsingName(
            &HSTRING::from(path.to_string_lossy().as_ref()),
            None::<&IBindCtx>,
        )
        .map_err(|e| format!("Не удалось открыть файл: {e}"))?;

        let requested = SIZE {
            cx: size as i32,
            cy: size as i32,
        };
        let flags = if thumbnail {
            SIIGBF(SIIGBF_THUMBNAILONLY.0 | SIIGBF_BIGGERSIZEOK.0)
        } else {
            SIIGBF(SIIGBF_ICONONLY.0 | SIIGBF_BIGGERSIZEOK.0)
        };

        let bitmap = factory
            .GetImage(requested, flags)
            .or_else(|_| factory.GetImage(requested, SIIGBF_ICONONLY))
            .map_err(|e| format!("Нет иконки или превью: {e}"))?;

        hbitmap_to_png(bitmap)
    })();

    CoUninitialize();
    result
}

#[cfg(windows)]
fn extract_shell_image(
    path: &Path,
    size: u32,
    thumbnail: bool,
) -> Result<String, String> {
    let path = path.to_path_buf();
    std::thread::spawn(move || unsafe {
        extract_shell_image_inner(&path, size, thumbnail)
    })
    .join()
    .map_err(|_| "Не удалось извлечь изображение".to_string())?
}

#[tauri::command]
fn file_thumbnail(
    state: State<AppState>,
    path: String,
    size: Option<u32>,
    thumbnail: Option<bool>,
) -> Result<String, String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err("Файл не найден".into());
    }

    let size = size.unwrap_or(64).clamp(16, 1024);
    let is_thumbnail = thumbnail.unwrap_or(false);
    let stamp = fs::metadata(&target)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    let key = format!("{path}|{stamp}|{size}|{is_thumbnail}");

    if let Some(cached) = state.thumbs.lock().unwrap().get(&key).cloned() {
        return Ok(cached);
    }

    let data = extract_shell_image(&target, size, is_thumbnail)?;
    let mut cache = state.thumbs.lock().unwrap();
    if cache.len() > 200 {
        cache.clear();
    }
    cache.insert(key, data.clone());
    Ok(data)
}

// ───────────────────────────── Запуск ─────────────────────────────

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
            if let Some(path) = find_add_arg(&argv) {
                let _ = app.emit("add-path", path);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            let path = data_file();
            let store = load_store_from(&path);
            app.manage(AppState {
                store: Mutex::new(store),
                running: Mutex::new(HashMap::new()),
                sys: Mutex::new(System::new()),
                thumbs: Mutex::new(HashMap::new()),
                text_cache: Mutex::new(HashMap::new()),
                path,
            });
            if context_menu_installed() {
                let _ = context_menu_install_all();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_store,
            save_entry,
            delete_entry,
            launch_entry,
            stop_entry,
            running_ids,
            process_stats,
            save_status,
            delete_status,
            move_status,
            save_group,
            delete_group,
            move_group,
            save_template,
            delete_template,
            save_subject,
            delete_subject,
            save_task,
            delete_task,
            open_in_explorer,
            open_terminal,
            reveal_data,
            data_path,
            app_config,
            set_data_dir,
            reset_data_dir,
            set_update_repo,
            check_update,
            download_update,
            apply_update,
            yandex_status,
            share_app,
            restart_app,
            backup_store,
            context_menu_status,
            set_context_menu,
            startup_path,
            inspect_path,
            storage_info,
            storage_set_root,
            storage_folders,
            storage_list,
            storage_import,
            search_storage,
            storage_delete,
            storage_file_data,
            storage_open,
            storage_create_folder,
            storage_delete_folder,
            storage_move,
            set_accent,
            set_theme,
            set_window_theme,
            file_thumbnail
        ])
        .run(tauri::generate_context!())
        .expect("Ошибка при запуске «Хаб»");
}
