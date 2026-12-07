import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { confirm as confirmDialog } from "@tauri-apps/plugin-dialog";
import { api } from "../api";
import { isTauri } from "../env";
import { hexAlpha, formatBytes, plural } from "../utils";
import type {
  StorageFile,
  StorageFolder,
  Store,
  Subject,
  Task,
} from "../types";
import { FileThumb } from "./FileThumb";
import { Modal } from "./Modal";
import {
  IconArrowUpRight,
  IconBook,
  IconCheck,
  IconFile,
  IconFolder,
  IconPencil,
  IconPlus,
  IconTrash,
  IconX,
} from "./Icons";

interface SubjectsViewProps {
  store: Store;
  search: string;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onSave: (subject: Subject) => Promise<Subject>;
  onDelete: (subject: Subject) => Promise<void>;
  onOpenFolder: (folder: string) => void;
  onAddTask: (subject: Subject, text: string) => Promise<void>;
  onToggleTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  notify: (kind: "ok" | "error", text: string) => void;
}

function errorText(error: unknown): string {
  return typeof error === "string"
    ? error
    : error instanceof Error
      ? error.message
      : String(error);
}

function emptySubject(): Subject {
  return {
    id: "",
    name: "",
    color: "#6c8cff",
    folder: "",
    description: "",
    examAt: "",
    notes: "",
    createdAt: new Date().toISOString(),
  };
}

function examDateLabel(value: string): string {
  if (!value) return "Экзамен не назначен";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function examCountdown(value: string): string {
  if (!value) return "";
  const target = new Date(`${value}T00:00:00`);
  if (Number.isNaN(target.getTime())) return "";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  if (days === 0) return "экзамен сегодня";
  if (days > 0) return `через ${days} ${plural(days, "день", "дня", "дней")}`;
  return `прошёл ${Math.abs(days)} ${plural(Math.abs(days), "день", "дня", "дней")} назад`;
}

interface SubjectEditorProps {
  open: boolean;
  initial: Subject | null;
  folders: StorageFolder[];
  onClose: () => void;
  onSave: (subject: Subject) => Promise<Subject>;
}

function SubjectEditor({
  open,
  initial,
  folders,
  onClose,
  onSave,
}: SubjectEditorProps) {
  const [draft, setDraft] = useState<Subject>(emptySubject);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(initial ?? emptySubject());
    setError(null);
    setSaving(false);
  }, [open, initial]);

  const patch = (changes: Partial<Subject>) =>
    setDraft((current) => ({ ...current, ...changes }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!draft.name.trim()) {
      setError("Укажите название предмета");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({ ...draft, name: draft.name.trim() });
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  }

  const isNew = !initial?.id;

  return (
    <Modal open={open} onClose={onClose} width={540}>
      <form className="entry-form" onSubmit={submit}>
        <header className="modal-head">
          <div>
            <h2>{isNew ? "Новый предмет" : "Редактировать предмет"}</h2>
            <p>Лекции, заметки, задачи и дата экзамена в одном месте</p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Закрыть"
            onClick={onClose}
          >
            <IconX size={18} />
          </button>
        </header>

        <div className="field-row">
          <div className="field">
            <label htmlFor="subject-name">Название</label>
            <input
              id="subject-name"
              autoFocus
              value={draft.name}
              onChange={(event) => patch({ name: event.target.value })}
              placeholder="Например, ИСиТ"
            />
          </div>
          <div className="field">
            <label htmlFor="subject-color">Цвет</label>
            <input
              id="subject-color"
              type="color"
              className="subject-color-input"
              value={draft.color}
              onChange={(event) => patch({ color: event.target.value })}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="subject-folder">Папка в хранилище</label>
          <input
            id="subject-folder"
            list="subject-folder-options"
            value={draft.folder}
            onChange={(event) => patch({ folder: event.target.value })}
            placeholder="Выберите существующую или введите новую"
            spellCheck={false}
          />
          <datalist id="subject-folder-options">
            {folders.map((folder) => (
              <option key={folder.name} value={folder.name} />
            ))}
          </datalist>
          <span className="muted-note">
            Файлы лекций будут показаны на карточке предмета.
          </span>
        </div>

        <div className="field">
          <label htmlFor="subject-description">Описание</label>
          <input
            id="subject-description"
            value={draft.description}
            onChange={(event) => patch({ description: event.target.value })}
            placeholder="Преподаватель, семестр, заметка"
          />
        </div>

        <div className="field">
          <label htmlFor="subject-exam">Дата экзамена</label>
          <input
            id="subject-exam"
            type="date"
            value={draft.examAt}
            onChange={(event) => patch({ examAt: event.target.value })}
          />
        </div>

        {error && <div className="form-error">{error}</div>}

        <footer className="modal-foot">
          <button type="button" className="btn ghost" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="btn primary" disabled={saving}>
            {saving ? "Сохранение…" : "Сохранить"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function SubjectsView({
  store,
  search,
  selectedId,
  onSelect,
  onSave,
  onDelete,
  onOpenFolder,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  notify,
}: SubjectsViewProps) {
  const [folders, setFolders] = useState<StorageFolder[]>([]);
  const [files, setFiles] = useState<StorageFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [editor, setEditor] = useState<{
    open: boolean;
    subject: Subject | null;
  }>({ open: false, subject: null });
  const [notes, setNotes] = useState("");
  const [noteState, setNoteState] = useState<
    "saved" | "dirty" | "saving" | "error"
  >("saved");
  const [taskText, setTaskText] = useState("");

  const selected =
    store.subjects.find((subject) => subject.id === selectedId) ?? null;

  useEffect(() => {
    api
      .storageFolders()
      .then(setFolders)
      .catch(() => undefined);
  }, [store.subjects]);

  useEffect(() => {
    if (!selected?.folder) {
      setFiles([]);
      return;
    }

    let alive = true;
    setFilesLoading(true);
    api
      .storageList(selected.folder)
      .then((next) => {
        if (alive) setFiles(next);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setFilesLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [selected?.id, selected?.folder]);

  useEffect(() => {
    if (!selected) return;
    setNotes(selected.notes);
    setNoteState("saved");
    setTaskText("");
  }, [selected?.id]);

  useEffect(() => {
    if (!selected || notes === selected.notes) return;
    setNoteState("dirty");
    const timer = setTimeout(async () => {
      setNoteState("saving");
      try {
        await onSave({ ...selected, notes });
        setNoteState("saved");
      } catch {
        setNoteState("error");
      }
    }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return store.subjects;
    return store.subjects.filter((subject) =>
      [subject.name, subject.description, subject.folder]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [store.subjects, search]);

  const subjectTasks = selected
    ? store.tasks.filter((task) => task.subjectId === selected.id)
    : [];

  async function saveEditor(subject: Subject): Promise<Subject> {
    const saved = await onSave(subject);
    setEditor({ open: false, subject: null });
    onSelect(saved.id);
    setFolders(await api.storageFolders());
    return saved;
  }

  async function removeSubject(subject: Subject) {
    const message = `Удалить предмет «${subject.name}»? Заметки и задачи удалятся, файлы в папке останутся.`;
    const approved = isTauri
      ? await confirmDialog(message, {
          title: "Предмет",
          kind: "warning",
        })
      : window.confirm(message);
    if (!approved) return;

    try {
      await onDelete(subject);
      onSelect(null);
    } catch (error) {
      notify("error", errorText(error));
    }
  }

  async function addTask(event: FormEvent) {
    event.preventDefault();
    const text = taskText.trim();
    if (!text || !selected) return;
    setTaskText("");
    await onAddTask(selected, text);
  }

  async function openFile(file: StorageFile) {
    try {
      await api.storageOpen(file.path);
    } catch (error) {
      notify("error", errorText(error));
    }
  }

  const noteLabel =
    noteState === "saved"
      ? "Сохранено"
      : noteState === "saving"
        ? "Сохранение…"
        : noteState === "error"
          ? "Ошибка сохранения"
          : "Не сохранено";

  return (
    <div className="subjects-view">
      <div className="content-head">
        <div>
          <h1>Предметы</h1>
          <p>
            {store.subjects.length}{" "}
            {plural(
              store.subjects.length,
              "предмет",
              "предмета",
              "предметов",
            )}
          </p>
        </div>
        <button
          type="button"
          className="btn primary"
          onClick={() => setEditor({ open: true, subject: null })}
        >
          <IconPlus size={15} />
          Новый предмет
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <IconBook size={22} />
          </div>
          <h3>
            {search.trim()
              ? "Ничего не найдено"
              : "Пока нет предметов"}
          </h3>
          <p>
            {search.trim()
              ? "Попробуйте изменить поисковый запрос."
              : "Создайте предмет, выберите папку с лекциями и добавьте дату экзамена."}
          </p>
          {!search.trim() && (
            <button
              type="button"
              className="btn primary"
              onClick={() => setEditor({ open: true, subject: null })}
            >
              <IconPlus size={15} />
              Создать предмет
            </button>
          )}
        </div>
      ) : (
        <div className="subject-grid">
          {visible.map((subject) => {
            const tasks = store.tasks.filter(
              (task) => task.subjectId === subject.id && !task.done,
            );
            const folder = folders.find(
              (item) => item.name === subject.folder,
            );
            const style = {
              "--subject-color": subject.color,
            } as CSSProperties;

            return (
              <div
                className="subject-card"
                key={subject.id}
                style={style}
                onClick={() => onSelect(subject.id)}
              >
                <div className="subject-card-top">
                  <div
                    className="subject-icon"
                    style={{
                      background: hexAlpha(subject.color, 0.14),
                      color: subject.color,
                      borderColor: hexAlpha(subject.color, 0.24),
                    }}
                  >
                    {subject.name.charAt(0).toUpperCase() || "П"}
                  </div>
                  <div className="subject-titles">
                    <h3>{subject.name}</h3>
                    <p>{subject.description || "Без описания"}</p>
                  </div>
                </div>

                <div className="subject-meta">
                  <span>
                    <IconFolder size={12} />
                    {subject.folder || "Без папки"}
                  </span>
                  <span>
                    <IconFile size={12} />
                    {folder?.files ?? 0}{" "}
                    {plural(folder?.files ?? 0, "файл", "файла", "файлов")}
                  </span>
                  <span>
                    <IconCheck size={12} />
                    {tasks.length}{" "}
                    {plural(tasks.length, "задача", "задачи", "задач")}
                  </span>
                </div>

                <div className="subject-exam">
                  {subject.examAt ? (
                    <>
                      <span>{examDateLabel(subject.examAt)}</span>
                      <b>{examCountdown(subject.examAt)}</b>
                    </>
                  ) : (
                    <span className="muted-note">Экзамен не назначен</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={!!selected}
        onClose={() => onSelect(null)}
        variant="drawer"
        width={560}
      >
        {selected && (
          <div className="subject-panel">
            <header className="detail-head">
              <div
                className="entry-icon big"
                style={{
                  background: hexAlpha(selected.color, 0.14),
                  color: selected.color,
                  borderColor: hexAlpha(selected.color, 0.24),
                }}
              >
                {selected.name.charAt(0).toUpperCase()}
              </div>
              <div className="detail-title">
                <h2>{selected.name}</h2>
                <div className="detail-sub">
                  {selected.description || "Предмет"}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                title="Изменить"
                onClick={() =>
                  setEditor({ open: true, subject: selected })
                }
              >
                <IconPencil size={16} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Закрыть"
                onClick={() => onSelect(null)}
              >
                <IconX size={18} />
              </button>
            </header>

            <div className="subject-exam-card">
              <div>
                <span>Экзамен</span>
                <b>{examDateLabel(selected.examAt)}</b>
              </div>
              {selected.examAt && (
                <span className="subject-exam-count">
                  {examCountdown(selected.examAt)}
                </span>
              )}
            </div>

            <section className="detail-section">
              <div className="section-head">
                <h3>Файлы предмета</h3>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => onOpenFolder(selected.folder)}
                  disabled={!selected.folder}
                >
                  <IconFolder size={13} />
                  Открыть папку
                </button>
              </div>

              {!selected.folder ? (
                <p className="muted-note">
                  Папка не выбрана. Укажите её при редактировании предмета.
                </p>
              ) : filesLoading ? (
                <p className="muted-note">Загрузка файлов…</p>
              ) : files.length === 0 ? (
                <p className="muted-note">В папке пока нет файлов.</p>
              ) : (
                <div className="subject-files">
                  {files.slice(0, 8).map((file) => (
                    <div className="subject-file" key={file.path}>
                      <span className="subject-file-thumb">
                        <FileThumb file={file} />
                      </span>
                      <div className="subject-file-info">
                        <span title={file.name}>{file.name}</span>
                        <small>{formatBytes(file.size)}</small>
                      </div>
                      <button
                        type="button"
                        className="icon-btn tiny"
                        title="Открыть"
                        onClick={() => void openFile(file)}
                      >
                        <IconArrowUpRight size={13} />
                      </button>
                    </div>
                  ))}
                  {files.length > 8 && (
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => onOpenFolder(selected.folder)}
                    >
                      Ещё {files.length - 8} файлов
                    </button>
                  )}
                </div>
              )}
            </section>

            <section className="detail-section">
              <div className="section-head">
                <h3>Заметки</h3>
                <span className={`save-state ${noteState}`}>
                  {noteLabel}
                </span>
              </div>
              <textarea
                className="notes"
                value={notes}
                placeholder="Конспект, ссылки, важные темы…"
                onChange={(event) => setNotes(event.target.value)}
              />
            </section>

            <section className="detail-section">
              <div className="section-head">
                <h3>
                  Задачи{" "}
                  <span className="count-chip">{subjectTasks.length}</span>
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
                {subjectTasks.length === 0 && (
                  <p className="muted-note">Пока нет задач</p>
                )}
                {subjectTasks.map((task) => (
                  <div
                    className={`task${task.done ? " done" : ""}`}
                    key={task.id}
                  >
                    <button
                      type="button"
                      className={`task-check${task.done ? " checked" : ""}`}
                      aria-label={
                        task.done
                          ? "Вернуть в работу"
                          : "Отметить выполненной"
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
                onClick={() => void removeSubject(selected)}
              >
                <IconTrash size={14} />
                Удалить предмет
              </button>
            </footer>
          </div>
        )}
      </Modal>

      <SubjectEditor
        open={editor.open}
        initial={editor.subject}
        folders={folders}
        onClose={() => setEditor({ open: false, subject: null })}
        onSave={saveEditor}
      />
    </div>
  );
}
