import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  confirm as confirmDialog,
  open as openDialog,
} from "@tauri-apps/plugin-dialog";
import { api } from "../api";
import { isTauri } from "../env";
import { fileTone } from "../fileTypes";
import { renderPdfPreview } from "../pdf";
import type {
  SearchHit,
  StorageFile,
  StorageFolder,
  StorageInfo,
} from "../types";
import { formatBytes, formatDate, plural } from "../utils";
import { FileThumb } from "./FileThumb";
import { Modal } from "./Modal";
import {
  IconArrowUpRight,
  IconEye,
  IconFile,
  IconFolder,
  IconGrid,
  IconList,
  IconPlus,
  IconSearch,
  IconTrash,
  IconUpload,
  IconX,
} from "./Icons";

interface StorageViewProps {
  search: string;
  notify: (kind: "ok" | "error", text: string) => void;
}

function errorText(error: unknown): string {
  return typeof error === "string"
    ? error
    : error instanceof Error
      ? error.message
      : String(error);
}

export function StorageView({ search, notify }: StorageViewProps) {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [folders, setFolders] = useState<StorageFolder[]>([]);
  const [files, setFiles] = useState<StorageFile[]>([]);
  const [folder, setFolder] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [dropActive, setDropActive] = useState(false);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [moveTarget, setMoveTarget] = useState("");
  const [moving, setMoving] = useState(false);
  const [preview, setPreview] = useState<StorageFile | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const [contentMode, setContentMode] = useState(false);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  async function load() {
    try {
      const [nextInfo, nextFolders, nextFiles] = await Promise.all([
        api.storageInfo(),
        api.storageFolders(),
        api.storageList(folder),
      ]);
      setInfo(nextInfo);
      setFolders(nextFolders);
      setFiles(nextFiles);
    } catch (error) {
      notify("error", errorText(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    setSelected(new Set());
    setMoveTarget("");
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder]);

  useEffect(() => {
    setSelected((current) => {
      const valid = new Set(files.map((file) => file.path));
      const next = new Set([...current].filter((path) => valid.has(path)));
      return next.size === current.size ? current : next;
    });
  }, [files]);

  function toggleSelect(path: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  async function moveSelected() {
    if (selected.size === 0) return;
    setMoving(true);
    try {
      const count = await api.storageMove(
        [...selected],
        moveTarget || null,
      );
      notify(
        "ok",
        count > 0
          ? `Перемещено файлов: ${count}`
          : "Файлы уже находятся в этой папке",
      );
      setSelected(new Set());
      await load();
    } catch (error) {
      notify("error", errorText(error));
    } finally {
      setMoving(false);
    }
  }

  async function deleteSelected() {
    if (selected.size === 0) return;
    const count = selected.size;
    const message = `Удалить выбранные файлы (${count})? Они переместятся в корзину.`;
    const approved = isTauri
      ? await confirmDialog(message, {
          title: "Хранилище",
          kind: "warning",
        })
      : window.confirm(message);
    if (!approved) return;

    try {
      await Promise.all(
        [...selected].map((path) => api.storageDelete(path)),
      );
      notify("ok", `Удалено файлов: ${count}`);
      setSelected(new Set());
    } catch (error) {
      notify("error", errorText(error));
    } finally {
      await load();
    }
  }

  async function importPaths(paths: string[]) {
    if (!paths.length) return;
    try {
      const count = await api.storageImport(folder, paths);
      notify("ok", `Добавлено файлов: ${count}`);
      await load();
    } catch (error) {
      notify("error", errorText(error));
    }
  }

  useEffect(() => {
    if (!isTauri) return;

    let disposed = false;
    let unlisten: (() => void) | undefined;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setDropActive(true);
        } else if (payload.type === "leave") {
          setDropActive(false);
        } else if (payload.type === "drop") {
          setDropActive(false);
          void importPaths(payload.paths);
        }
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      unlisten?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return files;
    return files.filter((file) =>
      [file.name, file.folder].join(" ").toLowerCase().includes(query),
    );
  }, [files, search]);

  useEffect(() => {
    if (!contentMode) {
      setHits([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    const query = search.trim();
    if (query.length < 2) {
      setHits([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    let alive = true;
    setSearching(true);
    setSearchError(null);

    const timer = setTimeout(async () => {
      try {
        const next = await api.searchStorage(query, folder);
        if (alive) setHits(next);
      } catch (error) {
        if (alive) setSearchError(errorText(error));
      } finally {
        if (alive) setSearching(false);
      }
    }, 450);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [contentMode, search, folder]);

  const allSelected =
    visible.length > 0 &&
    visible.every((file) => selected.has(file.path));
  const someSelected = visible.some((file) => selected.has(file.path));

  function toggleSelectAll() {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(visible.map((file) => file.path)));
    }
  }

  async function pickFiles() {
    if (!isTauri) {
      const path = window.prompt(
        "Путь к файлу (демо-режим)",
        "C:\\Users\\kotee\\Downloads\\материал.pdf",
      );
      if (path) await importPaths([path]);
      return;
    }

    try {
      const result = await openDialog({
        multiple: true,
        directory: false,
        title: "Добавить файлы в хранилище",
      });
      const paths = Array.isArray(result)
        ? result
        : result
          ? [result]
          : [];
      await importPaths(paths);
    } catch (error) {
      notify("error", errorText(error));
    }
  }

  async function openRoot() {
    if (!info) return;
    try {
      await api.openInExplorer(info.root);
    } catch (error) {
      notify("error", errorText(error));
    }
  }

  async function openPreview(file: StorageFile) {
    setPreview(file);
    setPreviewImage(null);
    setPreviewError(null);
    setPreviewLoading(true);
    try {
      if (file.ext === "pdf") {
        const base64 = await api.storageFileData(file.path);
        setPreviewImage(await renderPdfPreview(base64, 1.4));
      } else {
        const data = await api.fileThumbnail(file.path, 1200, true);
        if (data) setPreviewImage(data);
        else setPreviewError("Превью недоступно");
      }
    } catch (error) {
      setPreviewError(errorText(error));
    } finally {
      setPreviewLoading(false);
    }
  }

  async function openFile(file: StorageFile) {
    try {
      await api.storageOpen(file.path);
    } catch (error) {
      notify("error", errorText(error));
    }
  }

  async function revealFile(file: StorageFile) {
    try {
      await api.openInExplorer(file.path);
    } catch (error) {
      notify("error", errorText(error));
    }
  }

  async function deleteFile(file: StorageFile) {
    const message = `Удалить «${file.name}»? Файл переместится в корзину.`;
    const approved = isTauri
      ? await confirmDialog(message, {
          title: "Хранилище",
          kind: "warning",
        })
      : window.confirm(message);
    if (!approved) return;

    try {
      await api.storageDelete(file.path);
      notify("ok", "Файл удалён");
      await load();
    } catch (error) {
      notify("error", errorText(error));
    }
  }

  async function createFolder(event: FormEvent) {
    event.preventDefault();
    const name = newFolder?.trim();
    if (!name || creating) return;

    setCreating(true);
    try {
      const created = await api.storageCreateFolder(name);
      setNewFolder(null);
      setFolder(created);
      notify("ok", "Папка создана");
    } catch (error) {
      notify("error", errorText(error));
    } finally {
      setCreating(false);
    }
  }

  async function deleteFolder() {
    if (folder === null || folder === "") return;
    const approved = isTauri
      ? await confirmDialog(
          `Удалить папку «${folder}»? Внутри не должно быть файлов.`,
          { title: "Хранилище", kind: "warning" },
        )
      : window.confirm(`Удалить папку «${folder}»?`);
    if (!approved) return;

    try {
      await api.storageDeleteFolder(folder);
      setFolder(null);
      notify("ok", "Папка удалена");
    } catch (error) {
      notify("error", errorText(error));
    }
  }

  const currentLabel =
    folder === null ? "Все файлы" : folder === "" ? "Без папки" : folder;

  return (
    <div className="storage-view">
      <div className="content-head">
        <div>
          <h1>Хранилище</h1>
          <p>
            {info
              ? `${info.files} файлов · ${formatBytes(info.totalBytes)} · свободно ${formatBytes(info.freeBytes)}`
              : "Загрузка…"}
          </p>
        </div>
        <div className="storage-head-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() => void openRoot()}
            disabled={!info}
          >
            <IconFolder size={14} />
            Открыть папку
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => void pickFiles()}
          >
            <IconUpload size={14} />
            Добавить файлы
          </button>
        </div>
      </div>

      <div className="storage-toolbar">
        <div className="storage-chips">
          <button
            type="button"
            className={`storage-chip${folder === null ? " active" : ""}`}
            onClick={() => setFolder(null)}
          >
            Все файлы
            {info && <span>{info.files}</span>}
          </button>
          <button
            type="button"
            className={`storage-chip${folder === "" ? " active" : ""}`}
            onClick={() => setFolder("")}
          >
            Без папки
          </button>
          {folders.map((item) => (
            <button
              type="button"
              key={item.name}
              className={`storage-chip${folder === item.name ? " active" : ""}`}
              onClick={() => setFolder(item.name)}
            >
              {item.name}
              {item.files > 0 && <span>{item.files}</span>}
            </button>
          ))}
          <button
            type="button"
            className="storage-chip add"
            onClick={() => setNewFolder("")}
          >
            <IconPlus size={12} />
            Папка
          </button>
          {folder !== null && folder !== "" && (
            <button
              type="button"
              className="icon-btn tiny"
              title="Удалить папку"
              onClick={() => void deleteFolder()}
            >
              <IconTrash size={13} />
            </button>
          )}
        </div>
        <div className="storage-toolbar-right">
          {info?.yandex && <span className="yandex-badge">Яндекс.Диск</span>}
          <button
            type="button"
            className={`storage-chip${contentMode ? " active" : ""}`}
            onClick={() => setContentMode((value) => !value)}
            title="Искать по содержимому файлов"
          >
            <IconSearch size={12} />
            По тексту
          </button>
          <div className="storage-layout">
            <button
              type="button"
              className={layout === "list" ? "active" : ""}
              title="Списком"
              aria-label="Показать списком"
              onClick={() => setLayout("list")}
            >
              <IconList size={14} />
            </button>
            <button
              type="button"
              className={layout === "grid" ? "active" : ""}
              title="Плиткой"
              aria-label="Показать плиткой"
              onClick={() => setLayout("grid")}
            >
              <IconGrid size={14} />
            </button>
          </div>
        </div>
      </div>

      {newFolder !== null && (
        <form className="storage-new-folder" onSubmit={createFolder}>
          <input
            autoFocus
            value={newFolder}
            onChange={(event) => setNewFolder(event.target.value)}
            placeholder="Название папки"
          />
          <button
            type="submit"
            className="btn primary small"
            disabled={creating || !newFolder.trim()}
          >
            Создать
          </button>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setNewFolder(null)}
          >
            Отмена
          </button>
        </form>
      )}

      {selected.size > 0 && !contentMode && (
        <div className="storage-selection">
          <span className="storage-selection-count">
            Выбрано: {selected.size}
          </span>
          <select
            className="storage-move-select"
            value={moveTarget}
            onChange={(event) => setMoveTarget(event.target.value)}
            aria-label="Куда переместить"
          >
            {folder !== "" && <option value="">Без папки</option>}
            {folders
              .filter((item) => item.name !== folder)
              .map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
          </select>
          <button
            type="button"
            className="btn primary small"
            disabled={moving}
            onClick={() => void moveSelected()}
          >
            Переместить
          </button>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => void deleteSelected()}
          >
            Удалить
          </button>
          <button
            type="button"
            className="icon-btn tiny"
            title="Снять выбор"
            onClick={() => setSelected(new Set())}
          >
            <IconX size={13} />
          </button>
        </div>
      )}

      {contentMode ? (
        <div className="search-results">
          {searching ? (
            <p className="muted-note">
              Поиск по тексту… Первый раз может занять несколько секунд.
            </p>
          ) : search.trim().length < 2 ? (
            <div className="storage-empty">
              <div className="empty-icon">
                <IconSearch size={22} />
              </div>
              <h3>Поиск по содержимому</h3>
              <p>
                Введите минимум 2 символа в поиске сверху — Хаб заглянет
                внутрь PDF, DOCX, PPTX и TXT.
              </p>
            </div>
          ) : searchError ? (
            <div className="storage-empty">
              <div className="empty-icon">
                <IconSearch size={22} />
              </div>
              <h3>Не удалось выполнить поиск</h3>
              <p className="warning-text">{searchError}</p>
            </div>
          ) : hits.length === 0 ? (
            <div className="storage-empty">
              <div className="empty-icon">
                <IconSearch size={22} />
              </div>
              <h3>Ничего не найдено</h3>
              <p>
                Совпадений в тексте файлов нет. Сканы без OCR не
                индексируются.
              </p>
            </div>
          ) : (
            <>
              <p className="muted-note">Найдено файлов: {hits.length}</p>
              {hits.map((hit) => (
                <div
                  className="search-hit"
                  key={hit.path}
                  onClick={() => void openPreview(hit)}
                >
                  <span className={`file-icon ${fileTone(hit.ext)}`}>
                    {hit.ext ? hit.ext.slice(0, 4).toUpperCase() : "FILE"}
                  </span>
                  <div className="search-hit-main">
                    <div className="search-hit-top">
                      <span className="search-hit-name" title={hit.name}>
                        {hit.name}
                      </span>
                      <span className="search-hit-meta">
                        {hit.folder || "Без папки"} · {hit.matches}{" "}
                        {plural(
                          hit.matches,
                          "совпадение",
                          "совпадения",
                          "совпадений",
                        )}
                      </span>
                    </div>
                    <p className="search-hit-snippet">{hit.snippet}</p>
                  </div>
                  <button
                    type="button"
                    className="icon-btn tiny"
                    title="Открыть"
                    onClick={(event) => {
                      event.stopPropagation();
                      void openFile(hit);
                    }}
                  >
                    <IconArrowUpRight size={14} />
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      ) : visible.length > 0 && layout === "grid" ? (
        <div className="file-grid">
          {visible.map((file) => (
            <div
              key={file.path}
              className={`file-card${selected.has(file.path) ? " selected" : ""}`}
              onClick={() => void openPreview(file)}
            >
              <span
                className="file-card-check"
                onClick={(event) => event.stopPropagation()}
              >
                <input
                  type="checkbox"
                  className="storage-check"
                  checked={selected.has(file.path)}
                  onChange={() => toggleSelect(file.path)}
                  aria-label={`Выбрать ${file.name}`}
                />
              </span>
              <FileThumb file={file} />
              <div
                className="file-card-actions"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  className="icon-btn tiny"
                  title="Открыть"
                  aria-label={`Открыть ${file.name}`}
                  onClick={() => void openFile(file)}
                >
                  <IconArrowUpRight size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn tiny"
                  title="Показать в проводнике"
                  aria-label={`Показать ${file.name}`}
                  onClick={() => void revealFile(file)}
                >
                  <IconFolder size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn tiny"
                  title="Удалить"
                  aria-label={`Удалить ${file.name}`}
                  onClick={() => void deleteFile(file)}
                >
                  <IconTrash size={13} />
                </button>
              </div>
              <div className="file-card-body">
                <span className="file-card-name" title={file.name}>
                  {file.name}
                </span>
                <span className="file-card-meta">
                  {file.folder || "Без папки"} · {formatBytes(file.size)}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
      <div className="storage-table">
        <div className="storage-row storage-row-head">
          <span className="storage-check-cell">
            <input
              type="checkbox"
              className="storage-check"
              checked={allSelected}
              ref={(element) => {
                if (element) {
                  element.indeterminate = !allSelected && someSelected;
                }
              }}
              onChange={toggleSelectAll}
              aria-label="Выбрать все"
            />
          </span>
          <span>Имя</span>
          <span>Папка</span>
          <span>Размер</span>
          <span>Изменён</span>
          <span />
        </div>

        {visible.length === 0 ? (
          <div className="storage-empty">
            <div className="empty-icon">
              <IconFile size={22} />
            </div>
            <h3>
              {loading
                ? "Загрузка…"
                : search.trim()
                  ? "Ничего не найдено"
                  : "Пока нет файлов"}
            </h3>
            <p>
              {search.trim()
                ? "Попробуйте изменить поисковый запрос."
                : "Перетащите файлы сюда или нажмите «Добавить файлы». Они скопируются в папку хранилища."}
            </p>
            {!search.trim() && (
              <button
                type="button"
                className="btn primary"
                onClick={() => void pickFiles()}
              >
                <IconUpload size={14} />
                Добавить файлы
              </button>
            )}
          </div>
        ) : (
          visible.map((file) => (
            <div
              className={`storage-row${selected.has(file.path) ? " selected" : ""}`}
              key={file.path}
            >
              <span className="storage-check-cell">
                <input
                  type="checkbox"
                  className="storage-check"
                  checked={selected.has(file.path)}
                  onChange={() => toggleSelect(file.path)}
                  aria-label={`Выбрать ${file.name}`}
                />
              </span>
              <div className="storage-name">
                <span className={`file-icon ${fileTone(file.ext)}`}>
                  {file.ext ? file.ext.slice(0, 4).toUpperCase() : "FILE"}
                </span>
                <span className="storage-name-text" title={file.name}>
                  {file.name}
                </span>
              </div>
              <span className="storage-folder">
                {file.folder || "Без папки"}
              </span>
              <span className="storage-size">{formatBytes(file.size)}</span>
              <span className="storage-date">
                {formatDate(file.modified)}
              </span>
              <div className="storage-row-actions">
                <button
                  type="button"
                  className="icon-btn tiny"
                  title="Предпросмотр"
                  aria-label={`Предпросмотр ${file.name}`}
                  onClick={() => void openPreview(file)}
                >
                  <IconEye size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn tiny"
                  title="Открыть"
                  aria-label={`Открыть ${file.name}`}
                  onClick={() => void openFile(file)}
                >
                  <IconArrowUpRight size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn tiny"
                  title="Показать в проводнике"
                  aria-label={`Показать ${file.name}`}
                  onClick={() => void revealFile(file)}
                >
                  <IconFolder size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn tiny"
                  title="Удалить"
                  aria-label={`Удалить ${file.name}`}
                  onClick={() => void deleteFile(file)}
                >
                  <IconTrash size={13} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      )}

      {dropActive && (
        <div className="storage-drop">
          <IconUpload size={30} />
          <b>Отпустите файлы</b>
          <span>Они скопируются в «{currentLabel}»</span>
        </div>
      )}

      <Modal
        open={!!preview}
        onClose={() => setPreview(null)}
        width={820}
      >
        {preview && (
          <div className="preview">
            <header className="modal-head">
              <div>
                <h2>{preview.name}</h2>
                <p>
                  {preview.ext
                    ? preview.ext.toUpperCase()
                    : "Файл"}{" "}
                  · {formatBytes(preview.size)} ·{" "}
                  {formatDate(preview.modified)}
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Закрыть"
                onClick={() => setPreview(null)}
              >
                <IconX size={18} />
              </button>
            </header>

            <div className="preview-body">
              {previewLoading ? (
                <div className="preview-loading">Загрузка превью…</div>
              ) : previewImage ? (
                <img src={previewImage} alt={preview.name} />
              ) : (
                <div className="preview-error">
                  <IconFile size={30} />
                  <p>{previewError || "Превью недоступно"}</p>
                  <p className="muted-note">
                    Файл можно открыть в приложении по умолчанию.
                  </p>
                </div>
              )}
            </div>

            <footer className="modal-foot">
              <button
                type="button"
                className="btn ghost"
                onClick={() => void revealFile(preview)}
              >
                <IconFolder size={14} />
                Проводник
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => void openFile(preview)}
              >
                <IconArrowUpRight size={14} />
                Открыть
              </button>
            </footer>
          </div>
        )}
      </Modal>
    </div>
  );
}
