import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Entry, Group, ProcStat, Status, Task } from "../types";
import { formatBytes, formatDate, formatUptime, hexAlpha, plural } from "../utils";
import { EntryGlyph } from "./EntryGlyph";
import { Modal } from "./Modal";
import {
  IconCheck,
  IconCopy,
  IconFolder,
  IconPencil,
  IconPlay,
  IconPlus,
  IconShield,
  IconStar,
  IconStop,
  IconTerminal,
  IconTrash,
  IconX,
} from "./Icons";

interface DetailPanelProps {
  entry: Entry | null;
  statuses: Status[];
  groups: Group[];
  tasks: Task[];
  stat: ProcStat | undefined;
  running: boolean;
  onClose: () => void;
  onLaunch: () => void;
  onPatch: (patch: Partial<Entry>) => Promise<void>;
  onEdit: () => void;
  onDelete: () => void;
  onReveal: () => void;
  onTerminal: () => void;
  onCopy: (text: string) => void;
  onAddTask: (text: string) => Promise<void>;
  onToggleTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
}

type NoteState = "saved" | "dirty" | "saving" | "error";

export function DetailPanel({
  entry,
  statuses,
  groups,
  tasks,
  stat,
  running,
  onClose,
  onLaunch,
  onPatch,
  onEdit,
  onDelete,
  onReveal,
  onTerminal,
  onCopy,
  onAddTask,
  onToggleTask,
  onDeleteTask,
}: DetailPanelProps) {
  const [notes, setNotes] = useState("");
  const [noteState, setNoteState] = useState<NoteState>("saved");
  const [taskText, setTaskText] = useState("");

  useEffect(() => {
    if (!entry) return;
    setNotes(entry.notes);
    setNoteState("saved");
    setTaskText("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.id]);

  useEffect(() => {
    if (!entry || notes === entry.notes) return;
    setNoteState("dirty");
    const timer = setTimeout(async () => {
      setNoteState("saving");
      try {
        await onPatch({ notes });
        setNoteState("saved");
      } catch {
        setNoteState("error");
      }
    }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  const entryTasks = useMemo(
    () => tasks.filter((task) => task.entryId === entry?.id),
    [tasks, entry?.id],
  );

  async function addTask(event: FormEvent) {
    event.preventDefault();
    const text = taskText.trim();
    if (!text) return;
    setTaskText("");
    await onAddTask(text);
  }

  const status = statuses.find((item) => item.id === entry?.statusId);
  const group = groups.find((item) => item.id === entry?.groupId);
  const accent = status?.color ?? "#6c8cff";

  const noteLabel =
    noteState === "saved"
      ? "Сохранено"
      : noteState === "saving"
        ? "Сохранение…"
        : noteState === "error"
          ? "Ошибка сохранения"
          : "Не сохранено";

  return (
    <Modal open={!!entry} onClose={onClose} variant="drawer" width={480}>
      {entry && (
        <div className="detail">
          <header className="detail-head">
            <div
              className="entry-icon big"
              style={{
                background: hexAlpha(accent, 0.14),
                color: accent,
                borderColor: hexAlpha(accent, 0.22),
              }}
            >
              <EntryGlyph entry={entry} glyphSize={20} iconSize={52} />
            </div>
            <div className="detail-title">
              <h2>{entry.name}</h2>
              <div className="detail-sub">
                {entry.kind === "folder" ? "Папка" : "Приложение"}
                {status ? ` · ${status.name}` : ""}
                {group ? ` · ${group.name}` : ""}
              </div>
            </div>
            <button
              type="button"
              className={`icon-btn star${entry.favorite ? " is-fav" : ""}`}
              aria-label="Избранное"
              onClick={() => onPatch({ favorite: !entry.favorite })}
            >
              <IconStar size={17} filled={entry.favorite} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Закрыть"
              onClick={onClose}
            >
              <IconX size={18} />
            </button>
          </header>

          <div className="detail-actions">
            <button
              type="button"
              className={`btn wide${
                running
                  ? entry.runAsAdmin
                    ? " ghost"
                    : " danger"
                  : " primary"
              }`}
              disabled={running && entry.runAsAdmin}
              title={
                running && entry.runAsAdmin
                  ? "Запущено от администратора — остановить нельзя"
                  : undefined
              }
              onClick={onLaunch}
            >
              {running ? (
                entry.runAsAdmin ? (
                  <IconShield size={14} />
                ) : (
                  <IconStop size={14} />
                )
              ) : (
                <IconPlay size={14} />
              )}
              {running
                ? entry.runAsAdmin
                  ? "Не остановить"
                  : "Остановить"
                : entry.kind === "folder"
                  ? "Открыть"
                  : "Запустить"}
            </button>
            <button
              type="button"
              className="icon-btn boxed"
              title="Изменить"
              onClick={onEdit}
            >
              <IconPencil size={16} />
            </button>
            <button
              type="button"
              className="icon-btn boxed"
              title="Терминал здесь"
              onClick={onTerminal}
            >
              <IconTerminal size={16} />
            </button>
            <button
              type="button"
              className="icon-btn boxed"
              title={
                entry.kind === "folder"
                  ? "Открыть папку"
                  : "Показать в проводнике"
              }
              onClick={onReveal}
            >
              <IconFolder size={16} />
            </button>
          </div>

          {entry.kind === "app" && (
            <div className="detail-admin">
              <label className="switch-row">
                <span className="switch">
                  <input
                    type="checkbox"
                    checked={entry.runAsAdmin}
                    onChange={(event) =>
                      onPatch({ runAsAdmin: event.target.checked })
                    }
                  />
                  <span className="track" />
                </span>
                <span className="switch-label">
                  <IconShield size={14} />
                  Запускать от имени администратора
                </span>
              </label>
              <p className="muted-note">
                Windows покажет UAC. Остановить такое приложение из Хаба
                нельзя.
              </p>
            </div>
          )}

          <section className="detail-section">
            <h3>Сведения</h3>
            <div className="meta-list">
              <div className="meta-row">
                <span>Статус</span>
                <select
                  className="status-select"
                  value={entry.statusId}
                  onChange={(event) =>
                    onPatch({ statusId: event.target.value })
                  }
                >
                  {statuses.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="meta-row">
                <span>Группа</span>
                <select
                  className="status-select"
                  value={entry.groupId}
                  onChange={(event) =>
                    onPatch({ groupId: event.target.value })
                  }
                >
                  <option value="">Без группы</option>
                  {groups.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="meta-row">
                <span>Путь</span>
                <div className="meta-value">
                  <code title={entry.path}>{entry.path}</code>
                  <button
                    type="button"
                    className="icon-btn tiny"
                    title="Скопировать путь"
                    onClick={() => onCopy(entry.path)}
                  >
                    <IconCopy size={13} />
                  </button>
                </div>
              </div>
              {entry.args && (
                <div className="meta-row">
                  <span>Аргументы</span>
                  <div className="meta-value">
                    <code>{entry.args}</code>
                  </div>
                </div>
              )}
              {entry.workingDir && (
                <div className="meta-row">
                  <span>Рабочая папка</span>
                  <div className="meta-value">
                    <code title={entry.workingDir}>{entry.workingDir}</code>
                  </div>
                </div>
              )}
              <div className="meta-row">
                <span>Запусков</span>
                <b>
                  {entry.runCount}{" "}
                  {plural(entry.runCount, "раз", "раза", "раз")}
                </b>
              </div>
              <div className="meta-row">
                <span>Последний запуск</span>
                <b>{formatDate(entry.lastRunAt)}</b>
              </div>
              {running && stat && (
                <>
                  <div className="meta-row">
                    <span>CPU</span>
                    <b>{stat.cpu.toFixed(1)}%</b>
                  </div>
                  <div className="meta-row">
                    <span>Память</span>
                    <b>{formatBytes(stat.memory)}</b>
                  </div>
                  <div className="meta-row">
                    <span>Время работы</span>
                    <b>{formatUptime(stat.uptime)}</b>
                  </div>
                </>
              )}
              <div className="meta-row">
                <span>Добавлено</span>
                <b>{formatDate(entry.createdAt)}</b>
              </div>
            </div>
          </section>

          <section className="detail-section">
            <div className="section-head">
              <h3>Заметки</h3>
              <span className={`save-state ${noteState}`}>{noteLabel}</span>
            </div>
            <textarea
              className="notes"
              value={notes}
              placeholder="Свободные заметки: идеи, ссылки, важные детали…"
              onChange={(event) => setNotes(event.target.value)}
            />
          </section>

          <section className="detail-section">
            <div className="section-head">
              <h3>
                Задачи <span className="count-chip">{entryTasks.length}</span>
              </h3>
            </div>

            <form className="task-add" onSubmit={addTask}>
              <input
                value={taskText}
                onChange={(event) => setTaskText(event.target.value)}
                placeholder="Новая задача…"
              />
              <button
                type="submit"
                className="btn ghost small"
                disabled={!taskText.trim()}
                aria-label="Добавить задачу"
              >
                <IconPlus size={14} />
              </button>
            </form>

            <div className="task-list">
              {entryTasks.length === 0 && (
                <p className="muted-note">Пока нет задач</p>
              )}
              {entryTasks.map((task) => (
                <div
                  className={`task${task.done ? " done" : ""}`}
                  key={task.id}
                >
                  <button
                    type="button"
                    className={`task-check${task.done ? " checked" : ""}`}
                    aria-label={
                      task.done ? "Вернуть в работу" : "Отметить выполненной"
                    }
                    onClick={() => onToggleTask(task)}
                  >
                    {task.done && <IconCheck size={11} />}
                  </button>
                  <span className="task-text">{task.text}</span>
                  <button
                    type="button"
                    className="icon-btn tiny task-delete"
                    aria-label="Удалить задачу"
                    onClick={() => onDeleteTask(task)}
                  >
                    <IconTrash size={13} />
                  </button>
                </div>
              ))}
            </div>
          </section>

          <footer className="detail-foot">
            <button
              type="button"
              className="btn danger-ghost"
              onClick={onDelete}
            >
              <IconTrash size={14} />
              Удалить запись
            </button>
          </footer>
        </div>
      )}
    </Modal>
  );
}
