import { useEffect, useMemo, useRef, useState } from "react";
import {
  disable as autostartDisable,
  enable as autostartEnable,
  isEnabled as autostartIsEnabled,
} from "@tauri-apps/plugin-autostart";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api } from "./api";
import { isTauri } from "./env";
import type {
  Entry,
  Filter,
  Group,
  ProcStat,
  SortMode,
  Status,
  Store,
  Subject,
  Task,
  Template,
  Toast,
} from "./types";
import { baseName, emptyEntry } from "./types";
import { hexToRgb, lightenHex, plural } from "./utils";
import { DetailPanel } from "./components/DetailPanel";
import { EntryCard } from "./components/EntryCard";
import { EntryModal } from "./components/EntryModal";
import { Modal } from "./components/Modal";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import { StorageView } from "./components/StorageView";
import { SubjectsView } from "./components/SubjectsView";
import { TasksView } from "./components/TasksView";
import {
  IconCheck,
  IconLayers,
  IconPlus,
  IconSearch,
  IconStar,
  IconX,
} from "./components/Icons";

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  action: () => Promise<void> | void;
}

function errorText(error: unknown): string {
  return typeof error === "string"
    ? error
    : error instanceof Error
      ? error.message
      : String(error);
}

export default function App() {
  const [store, setStore] = useState<Store | null>(null);
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>({ type: "all" });
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortMode>("recent");
  const [editor, setEditor] = useState<{ open: boolean; entry: Entry | null }>(
    { open: false, entry: null },
  );
  const [detailId, setDetailId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dataPath, setDataPath] = useState("data.json");
  const [loading, setLoading] = useState(true);
  const [procStats, setProcStats] = useState<Record<string, ProcStat>>({});
  const [autostart, setAutostart] = useState(false);
  const [systemDark, setSystemDark] = useState(true);
  const [view, setView] = useState<"dashboard" | "storage" | "subjects">(
    "dashboard",
  );
  const [subjectId, setSubjectId] = useState<string | null>(null);

  const storeRef = useRef<Store | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const toastSeq = useRef(0);

  storeRef.current = store;

  function pushToast(kind: "ok" | "error", text: string) {
    const id = ++toastSeq.current;
    setToasts((current) => [...current, { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 3400);
  }

  useEffect(() => {
    let alive = true;

    api
      .loadStore()
      .then((loaded) => {
        if (alive) setStore(loaded);
      })
      .catch((error) => {
        if (alive) pushToast("error", errorText(error));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    api
      .runningIds()
      .then((ids) => {
        if (alive) setRunning(new Set(ids));
      })
      .catch(() => undefined);

    api.dataPath().then((path) => {
      if (alive) setDataPath(path);
    });

    const unlisten = api.onExited(({ id }) => {
      setRunning((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    });

    return () => {
      alive = false;
      void unlisten.then((fn) => fn());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isTauri) return;
    autostartIsEnabled()
      .then(setAutostart)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const accent = store?.accent?.trim() || "#6c8cff";
    const { r, g, b } = hexToRgb(accent);
    const root = document.documentElement;
    root.style.setProperty("--accent", accent);
    root.style.setProperty("--accent-rgb", `${r}, ${g}, ${b}`);
    root.style.setProperty("--accent-strong", lightenHex(accent, 0.16));
  }, [store?.accent]);

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(query.matches);
    const listener = (event: MediaQueryListEvent) =>
      setSystemDark(event.matches);
    query.addEventListener("change", listener);
    return () => query.removeEventListener("change", listener);
  }, []);

  const theme = store?.theme || "dark";
  const resolvedTheme =
    theme === "system" ? (systemDark ? "dark" : "light") : theme;

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
    if (isTauri) {
      void api.setWindowTheme(resolvedTheme).catch(() => undefined);
      void getCurrentWindow()
        .setTheme(resolvedTheme === "light" ? "light" : "dark")
        .catch(() => undefined);
    }
  }, [resolvedTheme]);

  useEffect(() => {
    if (loading || !storeRef.current) return;

    let alive = true;

    const openFromPath = async (path: string) => {
      try {
        const info = await api.inspectPath(path);
        if (!alive) return;
        const currentStatuses = storeRef.current?.statuses ?? [];
        const fallback =
          currentStatuses.find((status) => status.id === "active")?.id ??
          currentStatuses[0]?.id ??
          "";
        const draft = emptyEntry(fallback);
        setEditor({
          open: true,
          entry: {
            ...draft,
            path: info.path,
            kind: info.kind,
            name: baseName(info.name),
          },
        });
        setFilter({ type: "all" });
        setView("dashboard");
      } catch (error) {
        pushToast("error", errorText(error));
      }
    };

    api
      .startupPath()
      .then((path) => {
        if (alive && path) void openFromPath(path);
      })
      .catch(() => undefined);

    const unlisten = api.onAddPath((path) => {
      void openFromPath(path);
    });

    return () => {
      alive = false;
      void unlisten.then((fn) => fn());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  useEffect(() => {
    if (running.size === 0) {
      setProcStats({});
      return;
    }

    let alive = true;
    const tick = async () => {
      try {
        const list = await api.processStats();
        if (!alive) return;
        setProcStats(
          Object.fromEntries(list.map((stat) => [stat.id, stat])),
        );
      } catch {
        // метрики не критичны — просто пропускаем опрос
      }
    };

    void tick();
    const timer = window.setInterval(tick, 2000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [running.size]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (mod && event.key.toLowerCase() === "n") {
        event.preventDefault();
        if (!editor.open && !settingsOpen && !confirm) {
          setEditor({ open: true, entry: null });
        }
      }
      if (event.key === "Escape") {
        if (!editor.open && !settingsOpen && !confirm) {
          setDetailId(null);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor.open, settingsOpen, confirm]);

  const statuses = store?.statuses ?? [];
  const entries = store?.entries ?? [];

  const filtered = useMemo(() => {
    let list = [...entries];
    if (filter.type === "favorites") {
      list = list.filter((entry) => entry.favorite);
    } else if (filter.type === "status") {
      list = list.filter((entry) => entry.statusId === filter.id);
    } else if (filter.type === "group") {
      list = list.filter((entry) => entry.groupId === filter.id);
    }

    const query = search.trim().toLowerCase();
    if (query) {
      list = list.filter((entry) =>
        [entry.name, entry.description, entry.path, entry.tags.join(" ")]
          .join(" ")
          .toLowerCase()
          .includes(query),
      );
    }

    if (sort === "name") {
      list.sort((a, b) => a.name.localeCompare(b.name, "ru"));
    } else if (sort === "runs") {
      list.sort((a, b) => b.runCount - a.runCount);
    } else {
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return list;
  }, [entries, filter, search, sort]);

  const detailEntry = useMemo(
    () => entries.find((entry) => entry.id === detailId) ?? null,
    [entries, detailId],
  );

  const statusMap = useMemo(() => {
    const map = new Map<string, Status>();
    statuses.forEach((status) => map.set(status.id, status));
    return map;
  }, [statuses]);

  async function handleSaveEntry(
    entry: Entry,
    options?: { saveAsTemplate?: boolean },
  ) {
    const saved = await api.saveEntry(entry);
    let templates: Template[] | null = null;
    let templateSaved = false;

    if (options?.saveAsTemplate) {
      try {
        templates = await api.saveTemplate({
          id: "",
          name: saved.name,
          kind: saved.kind,
          description: saved.description,
          tags: saved.tags,
          statusId: saved.statusId,
          groupId: saved.groupId,
        });
        templateSaved = true;
      } catch (error) {
        pushToast("error", `Шаблон не сохранён: ${errorText(error)}`);
      }
    }

    setStore((current) => {
      if (!current) return current;
      const exists = current.entries.some((item) => item.id === saved.id);
      return {
        ...current,
        entries: exists
          ? current.entries.map((item) =>
              item.id === saved.id ? saved : item,
            )
          : [saved, ...current.entries],
        ...(templates ? { templates } : {}),
      };
    });
    setEditor({ open: false, entry: null });
    pushToast(
      "ok",
      templateSaved
        ? "Запись и шаблон сохранены"
        : entry.id
          ? "Изменения сохранены"
          : "Запись добавлена",
    );
  }

  async function patchEntry(id: string, patch: Partial<Entry>) {
    const current = storeRef.current?.entries.find((entry) => entry.id === id);
    if (!current) return;
    const saved = await api.saveEntry({ ...current, ...patch });
    setStore((state) =>
      state
        ? {
            ...state,
            entries: state.entries.map((entry) =>
              entry.id === saved.id ? saved : entry,
            ),
          }
        : state,
    );
  }

  async function launch(entry: Entry) {
    if (running.has(entry.id)) {
      if (entry.runAsAdmin) {
        pushToast(
          "error",
          "Приложение запущено от администратора — остановить его нельзя",
        );
        return;
      }
      try {
        await api.stopEntry(entry.id);
        setRunning((current) => {
          const next = new Set(current);
          next.delete(entry.id);
          return next;
        });
        pushToast("ok", "Остановлено");
      } catch (error) {
        pushToast("error", errorText(error));
      }
      return;
    }

    try {
      const result = await api.launchEntry(entry.id);
      setStore((current) =>
        current
          ? {
              ...current,
              entries: current.entries.map((item) =>
                item.id === result.entry.id ? result.entry : item,
              ),
            }
          : current,
      );
      if (result.tracked) {
        setRunning((current) => new Set(current).add(entry.id));
      }
      pushToast("ok", result.message);
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  function requestDelete(entry: Entry) {
    setConfirm({
      title: "Удалить запись?",
      message: `«${entry.name}» будет удалена вместе с заметками и задачами. Это действие нельзя отменить.`,
      confirmLabel: "Удалить",
      danger: true,
      action: async () => {
        await api.deleteEntry(entry.id);
        setStore((current) =>
          current
            ? {
                ...current,
                entries: current.entries.filter((item) => item.id !== entry.id),
                tasks: current.tasks.filter((task) => task.entryId !== entry.id),
              }
            : current,
        );
        setDetailId(null);
        setRunning((current) => {
          const next = new Set(current);
          next.delete(entry.id);
          return next;
        });
        pushToast("ok", "Запись удалена");
      },
    });
  }

  async function saveStatus(status: Status) {
    try {
      const next = await api.saveStatus(status);
      setStore((current) => (current ? { ...current, statuses: next } : current));
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  function requestDeleteStatus(status: Status) {
    setConfirm({
      title: `Удалить статус «${status.name}»?`,
      message:
        "Записи из этого статуса перейдут в первый статус списка. Сами записи не удалятся.",
      confirmLabel: "Удалить статус",
      danger: true,
      action: async () => {
        const next = await api.deleteStatus(status.id);
        setStore(next);
        if (filter.type === "status" && filter.id === status.id) {
          setFilter({ type: "all" });
        }
        pushToast("ok", "Статус удалён");
      },
    });
  }

  async function moveStatus(id: string, delta: number) {
    try {
      const next = await api.moveStatus(id, delta);
      setStore((current) => (current ? { ...current, statuses: next } : current));
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  async function saveSubject(subject: Subject): Promise<Subject> {
    const saved = await api.saveSubject(subject);
    setStore((current) => {
      if (!current) return current;
      const exists = current.subjects.some((item) => item.id === saved.id);
      return {
        ...current,
        subjects: exists
          ? current.subjects.map((item) =>
              item.id === saved.id ? saved : item,
            )
          : [...current.subjects, saved],
      };
    });
    pushToast("ok", subject.id ? "Предмет сохранён" : "Предмет добавлен");
    return saved;
  }

  async function deleteSubject(subject: Subject): Promise<void> {
    const next = await api.deleteSubject(subject.id);
    setStore(next);
    if (subjectId === subject.id) setSubjectId(null);
    pushToast("ok", "Предмет удалён");
  }

  async function openStorageFolder(folder: string) {
    try {
      const info = await api.storageInfo();
      const path = folder ? `${info.root}\\${folder}` : info.root;
      await api.openInExplorer(path);
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  async function changeTheme(nextTheme: string) {
    try {
      const saved = await api.setTheme(nextTheme);
      setStore((current) =>
        current ? { ...current, theme: saved } : current,
      );
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  async function changeAccent(accent: string) {
    try {
      const saved = await api.setAccent(accent);
      setStore((current) =>
        current ? { ...current, accent: saved } : current,
      );
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  async function saveGroup(group: Group) {
    try {
      const next = await api.saveGroup(group);
      setStore((current) => (current ? { ...current, groups: next } : current));
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  function requestDeleteGroup(group: Group) {
    setConfirm({
      title: `Удалить группу «${group.name}»?`,
      message:
        "Записи останутся в Хабе, но потеряют эту группу. Действие нельзя отменить.",
      confirmLabel: "Удалить группу",
      danger: true,
      action: async () => {
        const next = await api.deleteGroup(group.id);
        setStore(next);
        if (filter.type === "group" && filter.id === group.id) {
          setFilter({ type: "all" });
        }
        pushToast("ok", "Группа удалена");
      },
    });
  }

  async function moveGroup(id: string, delta: number) {
    try {
      const next = await api.moveGroup(id, delta);
      setStore((current) => (current ? { ...current, groups: next } : current));
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  function requestDeleteTemplate(template: Template) {
    setConfirm({
      title: `Удалить шаблон «${template.name}»?`,
      message:
        "Записи, созданные по этому шаблону, останутся без изменений.",
      confirmLabel: "Удалить шаблон",
      danger: true,
      action: async () => {
        const next = await api.deleteTemplate(template.id);
        setStore((current) =>
          current ? { ...current, templates: next } : current,
        );
        pushToast("ok", "Шаблон удалён");
      },
    });
  }

  async function toggleAutostart(enabled: boolean) {
    try {
      if (enabled) {
        await autostartEnable();
      } else {
        await autostartDisable();
      }
      const actual = await autostartIsEnabled();
      setAutostart(actual);
      pushToast(
        "ok",
        actual ? "Автозапуск включён" : "Автозапуск выключен",
      );
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  async function addTask(
    entryId: string,
    subjectId: string,
    text: string,
  ) {
    try {
      const task = await api.saveTask({
        id: "",
        entryId,
        subjectId,
        text,
        done: false,
        createdAt: new Date().toISOString(),
      });
      setStore((current) =>
        current ? { ...current, tasks: [...current.tasks, task] } : current,
      );
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  async function toggleTask(task: Task) {
    try {
      const saved = await api.saveTask({ ...task, done: !task.done });
      setStore((current) =>
        current
          ? {
              ...current,
              tasks: current.tasks.map((item) =>
                item.id === saved.id ? saved : item,
              ),
            }
          : current,
      );
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  async function deleteTask(task: Task) {
    try {
      await api.deleteTask(task.id);
      setStore((current) =>
        current
          ? {
              ...current,
              tasks: current.tasks.filter((item) => item.id !== task.id),
            }
          : current,
      );
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  async function reveal(path: string) {
    try {
      await api.openInExplorer(path);
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  async function openTerminal(entry: Entry) {
    try {
      await api.openTerminal(
        entry.workingDir.trim() ? entry.workingDir : entry.path,
      );
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  function copyText(text: string) {
    const fallback = () => {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    };
    if (navigator.clipboard) {
      navigator.clipboard
        .writeText(text)
        .then(() => pushToast("ok", "Скопировано"))
        .catch(() => {
          fallback();
          pushToast("ok", "Скопировано");
        });
    } else {
      fallback();
      pushToast("ok", "Скопировано");
    }
  }

  async function backup() {
    try {
      const path = await api.backupStore();
      pushToast("ok", `Копия создана: ${path}`);
    } catch (error) {
      pushToast("error", errorText(error));
    }
  }

  const openTasks = store?.tasks.filter((task) => !task.done).length ?? 0;

  const heading =
    filter.type === "all"
      ? "Все записи"
      : filter.type === "favorites"
        ? "Избранное"
        : filter.type === "tasks"
          ? "Задачи"
          : filter.type === "group"
            ? store?.groups.find((group) => group.id === filter.id)?.name ??
              "Группа"
            : statusMap.get(filter.id)?.name ?? "Статус";

  const subtitle =
    filter.type === "tasks"
      ? `${openTasks} ${plural(openTasks, "открытая задача", "открытые задачи", "открытых задач")}`
      : filter.type === "favorites"
        ? `${filtered.length} ${plural(filtered.length, "запись", "записи", "записей")} в избранном`
        : `${filtered.length} ${plural(filtered.length, "запись", "записи", "записей")}`;

  if (loading || !store) {
    return (
      <div className="boot">
        <div className="boot-mark">Х</div>
        <span>Загрузка…</span>
      </div>
    );
  }

  return (
    <div className="app">
      <Sidebar
        store={store}
        filter={filter}
        onFilter={(next) => {
          setFilter(next);
          setView("dashboard");
        }}
        onNew={() => {
          setView("dashboard");
          setEditor({ open: true, entry: null });
        }}
        onSettings={() => setSettingsOpen(true)}
        onStorage={() => setView("storage")}
        storageActive={view === "storage"}
        onSubjects={() => setView("subjects")}
        subjectsActive={view === "subjects"}
        runningCount={running.size}
        demo={!isTauri}
      />

      <main className="main">
        <header className="topbar">
          <div className="search">
            <IconSearch size={15} />
            <input
              ref={searchRef}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Поиск"
              placeholder={
                view === "storage"
                  ? "Поиск по файлам…"
                  : view === "subjects"
                    ? "Поиск по предметам…"
                    : "Поиск по названию, тегам, пути…"
              }
            />
            {search && (
              <button
                type="button"
                className="icon-btn tiny"
                aria-label="Очистить поиск"
                onClick={() => setSearch("")}
              >
                <IconX size={13} />
              </button>
            )}
            <kbd>Ctrl K</kbd>
          </div>

          <div className="topbar-right">
            {view === "dashboard" && (
              <select
                className="sort-select"
                value={sort}
                onChange={(event) => setSort(event.target.value as SortMode)}
                aria-label="Сортировка"
              >
                <option value="recent">Сначала недавние</option>
                <option value="name">По названию</option>
                <option value="runs">По запускам</option>
              </select>
            )}
          </div>
        </header>

        <section className="content">
          {!isTauri && (
            <div className="demo-banner">
              Демо-режим браузера: интерфейс полностью рабочий, но запуск
              приложений доступен только в собранном .exe
            </div>
          )}

          {view === "storage" ? (
            <StorageView search={search} notify={pushToast} />
          ) : view === "subjects" ? (
            <SubjectsView
              store={store}
              search={search}
              selectedId={subjectId}
              onSelect={setSubjectId}
              onSave={saveSubject}
              onDelete={deleteSubject}
              onOpenFolder={(folder) => void openStorageFolder(folder)}
              onAddTask={async (subject, text) =>
                addTask("", subject.id, text)
              }
              onToggleTask={(task) => void toggleTask(task)}
              onDeleteTask={(task) => void deleteTask(task)}
              notify={pushToast}
            />
          ) : (
            <>
          <div className="content-head">
            <div>
              <h1>{heading}</h1>
              <p>{subtitle}</p>
            </div>
            <button
              type="button"
              className="btn primary"
              onClick={() => setEditor({ open: true, entry: null })}
            >
              <IconPlus size={15} />
              Новая запись
            </button>
          </div>

          {filter.type === "tasks" ? (
            <TasksView
              store={store}
              search={search}
              onToggle={(task) => void toggleTask(task)}
              onDelete={(task) => void deleteTask(task)}
              onOpenEntry={(id) => setDetailId(id)}
              onOpenSubject={(id) => {
                setSubjectId(id);
                setView("subjects");
              }}
            />
          ) : filtered.length === 0 ? (
            search.trim() ? (
              <div className="empty-state">
                <div className="empty-icon">
                  <IconSearch size={22} />
                </div>
                <h3>Ничего не найдено</h3>
                <p>
                  По запросу «{search}» нет записей. Попробуйте изменить
                  запрос или сбросить фильтры.
                </p>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    setSearch("");
                    setFilter({ type: "all" });
                  }}
                >
                  Сбросить фильтры
                </button>
              </div>
            ) : entries.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">
                  <IconLayers size={22} />
                </div>
                <h3>В хабе пока пусто</h3>
                <p>
                  Добавьте первое приложение или папку — и запускайте всё из
                  одного окна.
                </p>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => setEditor({ open: true, entry: null })}
                >
                  <IconPlus size={15} />
                  Добавить запись
                </button>
              </div>
            ) : (
              <div className="empty-state">
                <div className="empty-icon">
                  {filter.type === "favorites" ? (
                    <IconStar size={22} />
                  ) : (
                    <IconCheck size={22} />
                  )}
                </div>
                <h3>
                  {filter.type === "favorites"
                    ? "В избранном пусто"
                    : filter.type === "group"
                      ? "В группе пусто"
                      : "В этом статусе нет записей"}
                </h3>
                <p>
                  {filter.type === "favorites"
                    ? "Отметьте записи звёздочкой — они появятся здесь."
                    : filter.type === "group"
                      ? "Добавьте запись в группу через карточку или панель деталей."
                      : "Смените статус записи через карточку или панель деталей."}
                </p>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setFilter({ type: "all" })}
                >
                  Показать все записи
                </button>
              </div>
            )
          ) : (
            <div className="grid">
              {filtered.map((entry) => (
                <EntryCard
                  key={entry.id}
                  entry={entry}
                  status={statusMap.get(entry.statusId)}
                  group={store.groups.find(
                    (group) => group.id === entry.groupId,
                  )}
                  stat={procStats[entry.id]}
                  running={running.has(entry.id)}
                  onOpen={() => setDetailId(entry.id)}
                  onLaunch={() => void launch(entry)}
                  onToggleFavorite={() =>
                    void patchEntry(entry.id, {
                      favorite: !entry.favorite,
                    })
                  }
                  onEdit={() =>
                    setEditor({ open: true, entry })
                  }
                  onReveal={() => void reveal(entry.path)}
                  onTerminal={() => void openTerminal(entry)}
                  onDelete={() => requestDelete(entry)}
                />
              ))}
            </div>
          )}
            </>
          )}
        </section>
      </main>

      <EntryModal
        open={editor.open}
        entry={editor.entry}
        statuses={statuses}
        groups={store.groups}
        templates={store.templates}
        onClose={() => setEditor({ open: false, entry: null })}
        onSave={handleSaveEntry}
      />

      <DetailPanel
        entry={detailEntry}
        statuses={statuses}
        groups={store.groups}
        tasks={store.tasks}
        stat={detailEntry ? procStats[detailEntry.id] : undefined}
        running={detailEntry ? running.has(detailEntry.id) : false}
        onClose={() => setDetailId(null)}
        onLaunch={() => {
          if (detailEntry) void launch(detailEntry);
        }}
        onPatch={async (patch) => {
          if (detailEntry) await patchEntry(detailEntry.id, patch);
        }}
        onEdit={() => {
          if (detailEntry) setEditor({ open: true, entry: detailEntry });
        }}
        onDelete={() => {
          if (detailEntry) requestDelete(detailEntry);
        }}
        onReveal={() => {
          if (detailEntry) void reveal(detailEntry.path);
        }}
        onTerminal={() => {
          if (detailEntry) void openTerminal(detailEntry);
        }}
        onCopy={copyText}
        onAddTask={async (text) => {
          if (detailEntry) await addTask(detailEntry.id, "", text);
        }}
        onToggleTask={(task) => void toggleTask(task)}
        onDeleteTask={(task) => void deleteTask(task)}
      />

      <SettingsModal
        open={settingsOpen}
        store={store}
        dataPath={dataPath}
        autostart={autostart}
        accent={store.accent || "#6c8cff"}
        onAccent={(accent) => void changeAccent(accent)}
        theme={store.theme || "dark"}
        onTheme={(nextTheme) => void changeTheme(nextTheme)}
        onClose={() => setSettingsOpen(false)}
        onToggleAutostart={(enabled) => void toggleAutostart(enabled)}
        onSaveStatus={saveStatus}
        onDeleteStatus={requestDeleteStatus}
        onMoveStatus={(id, delta) => void moveStatus(id, delta)}
        onSaveGroup={saveGroup}
        onDeleteGroup={requestDeleteGroup}
        onMoveGroup={(id, delta) => void moveGroup(id, delta)}
        onDeleteTemplate={requestDeleteTemplate}
        onBackup={() => void backup()}
        onNotify={pushToast}
      />

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        width={430}
      >
        {confirm && (
          <div className="confirm">
            <h2>{confirm.title}</h2>
            <p>{confirm.message}</p>
            <div className="modal-foot">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setConfirm(null)}
              >
                Отмена
              </button>
              <button
                type="button"
                className={`btn ${confirm.danger ? "danger" : "primary"}`}
                onClick={() => {
                  const current = confirm;
                  setConfirm(null);
                  Promise.resolve(current.action()).catch((error) =>
                    pushToast("error", errorText(error)),
                  );
                }}
              >
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <div className="toasts">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast ${toast.kind}`}
            role="status"
          >
            {toast.kind === "ok" ? (
              <IconCheck size={15} />
            ) : (
              <IconX size={15} />
            )}
            <span>{toast.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
