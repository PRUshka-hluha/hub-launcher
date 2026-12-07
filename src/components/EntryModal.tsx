import { useEffect, useState, type FormEvent } from "react";
import { pickAppFile, pickFolder } from "../dialogs";
import { baseName, emptyEntry } from "../types";
import type { Entry, Group, Status, Template } from "../types";
import { Modal } from "./Modal";
import {
  IconApp,
  IconFolder,
  IconLayers,
  IconShield,
  IconStar,
  IconX,
} from "./Icons";

interface EntryModalProps {
  open: boolean;
  entry: Entry | null;
  statuses: Status[];
  groups: Group[];
  templates: Template[];
  onClose: () => void;
  onSave: (
    entry: Entry,
    options?: { saveAsTemplate?: boolean },
  ) => Promise<void>;
}

function errorText(error: unknown): string {
  return typeof error === "string"
    ? error
    : error instanceof Error
      ? error.message
      : String(error);
}

export function EntryModal({
  open,
  entry,
  statuses,
  groups,
  templates,
  onClose,
  onSave,
}: EntryModalProps) {
  const [draft, setDraft] = useState<Entry>(() => emptyEntry(""));
  const [tagsText, setTagsText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const isNew = !entry || !entry.id;

  useEffect(() => {
    if (!open) return;
    const fallback =
      statuses.find((status) => status.id === "active")?.id ??
      statuses[0]?.id ??
      "";
    setDraft(entry ?? emptyEntry(fallback));
    setTagsText((entry?.tags ?? []).join(", "));
    setError(null);
    setSaving(false);
    setTemplateId("");
    setSaveAsTemplate(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entry]);

  const patch = (changes: Partial<Entry>) =>
    setDraft((current) => ({ ...current, ...changes }));

  function applyTemplate(id: string) {
    setTemplateId(id);
    const template = templates.find((item) => item.id === id);
    if (!template) return;
    setDraft((current) => ({
      ...current,
      kind: template.kind,
      description: template.description,
      statusId: template.statusId || current.statusId,
      groupId: template.groupId,
    }));
    setTagsText(template.tags.join(", "));
  }

  async function browsePath() {
    const picked =
      draft.kind === "folder" ? await pickFolder() : await pickAppFile();
    if (!picked) return;
    patch({
      path: picked,
      name: draft.name.trim() ? draft.name : baseName(picked),
    });
  }

  async function browseWorkDir() {
    const picked = await pickFolder();
    if (picked) patch({ workingDir: picked });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!draft.name.trim()) {
      setError("Укажите название");
      return;
    }
    if (!draft.path.trim()) {
      setError(
        draft.kind === "folder"
          ? "Укажите путь к папке"
          : "Укажите путь к приложению",
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const tags = tagsText
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);
      await onSave(
        {
          ...draft,
          name: draft.name.trim(),
          path: draft.path.trim(),
          tags,
        },
        { saveAsTemplate: isNew && saveAsTemplate },
      );
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} width={580}>
      <form className="entry-form" onSubmit={submit}>
        <header className="modal-head">
          <div>
            <h2>{isNew ? "Новая запись" : "Редактировать запись"}</h2>
            <p>Приложение или папка, которую нужно запускать</p>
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

        {isNew && templates.length > 0 && (
          <div className="field">
            <label htmlFor="entry-template">Шаблон карточки</label>
            <select
              id="entry-template"
              value={templateId}
              onChange={(event) => applyTemplate(event.target.value)}
            >
              <option value="">Без шаблона — заполнить вручную</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="segmented">
          <button
            type="button"
            className={draft.kind === "app" ? "active" : ""}
            onClick={() => patch({ kind: "app" })}
          >
            <IconApp size={14} />
            Приложение
          </button>
          <button
            type="button"
            className={draft.kind === "folder" ? "active" : ""}
            onClick={() => patch({ kind: "folder" })}
          >
            <IconFolder size={14} />
            Папка
          </button>
        </div>

        <div className="field">
          <label htmlFor="entry-name">Название</label>
          <input
            id="entry-name"
            autoFocus
            value={draft.name}
            onChange={(event) => patch({ name: event.target.value })}
            placeholder="Например, Visual Studio Code"
          />
        </div>

        <div className="field">
          <label htmlFor="entry-path">
            {draft.kind === "folder" ? "Путь к папке" : "Путь к приложению"}
          </label>
          <div className="input-row">
            <input
              id="entry-path"
              value={draft.path}
              onChange={(event) => patch({ path: event.target.value })}
              placeholder="C:\Program Files\App\App.exe"
              spellCheck={false}
            />
            <button
              type="button"
              className="btn ghost"
              onClick={browsePath}
            >
              Обзор
            </button>
          </div>
        </div>

        {draft.kind === "app" && (
          <>
            <div className="field-row">
              <div className="field">
                <label htmlFor="entry-args">Аргументы</label>
                <input
                  id="entry-args"
                  value={draft.args}
                  onChange={(event) => patch({ args: event.target.value })}
                  placeholder="--profile dev"
                  spellCheck={false}
                />
              </div>
              <div className="field">
                <label htmlFor="entry-cwd">
                  Рабочая папка <span className="optional">необязательно</span>
                </label>
                <div className="input-row">
                  <input
                    id="entry-cwd"
                    value={draft.workingDir}
                    onChange={(event) =>
                      patch({ workingDir: event.target.value })
                    }
                    placeholder="по умолчанию — папка приложения"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={browseWorkDir}
                  >
                    …
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        <div className="field">
          <label htmlFor="entry-desc">Описание</label>
          <input
            id="entry-desc"
            value={draft.description}
            onChange={(event) => patch({ description: event.target.value })}
            placeholder="Коротко, зачем это нужно"
          />
        </div>

        <div className="field">
          <label htmlFor="entry-tags">
            Теги <span className="optional">через запятую</span>
          </label>
          <input
            id="entry-tags"
            value={tagsText}
            onChange={(event) => setTagsText(event.target.value)}
            placeholder="редактор, ежедневно"
          />
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="entry-status">Статус</label>
            <select
              id="entry-status"
              value={draft.statusId}
              onChange={(event) => patch({ statusId: event.target.value })}
            >
              {statuses.map((status) => (
                <option key={status.id} value={status.id}>
                  {status.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="entry-group">Группа</label>
            <select
              id="entry-group"
              value={draft.groupId}
              onChange={(event) => patch({ groupId: event.target.value })}
            >
              <option value="">Без группы</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="switch-row">
          <span className="switch">
            <input
              type="checkbox"
              checked={draft.favorite}
              onChange={(event) => patch({ favorite: event.target.checked })}
            />
            <span className="track" />
          </span>
          <span className="switch-label">
            <IconStar size={14} filled={draft.favorite} />
            Добавить в избранное
          </span>
        </label>

        {draft.kind === "app" && (
          <label className="switch-row">
            <span className="switch">
              <input
                type="checkbox"
                checked={draft.runAsAdmin}
                onChange={(event) =>
                  patch({ runAsAdmin: event.target.checked })
                }
              />
              <span className="track" />
            </span>
            <span className="switch-label">
              <IconShield size={14} />
              Запускать от имени администратора
            </span>
          </label>
        )}

        {isNew && (
          <label className="switch-row">
            <span className="switch">
              <input
                type="checkbox"
                checked={saveAsTemplate}
                onChange={(event) => setSaveAsTemplate(event.target.checked)}
              />
              <span className="track" />
            </span>
            <span className="switch-label">
              <IconLayers size={14} />
              Сохранить как шаблон карточки
            </span>
          </label>
        )}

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
