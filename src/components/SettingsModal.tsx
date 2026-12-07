import { useEffect, useState } from "react";
import { confirm as confirmDialog } from "@tauri-apps/plugin-dialog";
import { api } from "../api";
import { isTauri } from "../env";
import { pickFolder } from "../dialogs";
import type {
  AppConfigInfo,
  Group,
  Status,
  StorageInfo,
  Store,
  Template,
  UpdateInfo,
  YandexStatus,
} from "../types";
import { formatBytes, formatDate } from "../utils";
import { Modal } from "./Modal";
import {
  IconChevronDown,
  IconChevronUp,
  IconDatabase,
  IconFolder,
  IconLayers,
  IconPlus,
  IconPower,
  IconRefresh,
  IconShare,
  IconStorage,
  IconTrash,
  IconUpload,
  IconX,
} from "./Icons";

interface SettingsModalProps {
  open: boolean;
  store: Store;
  dataPath: string;
  autostart: boolean;
  accent: string;
  onAccent: (accent: string) => void;
  theme: string;
  onTheme: (theme: string) => void;
  onClose: () => void;
  onToggleAutostart: (enabled: boolean) => void;
  onSaveStatus: (status: Status) => Promise<void>;
  onDeleteStatus: (status: Status) => void;
  onMoveStatus: (id: string, delta: number) => void;
  onSaveGroup: (group: Group) => Promise<void>;
  onDeleteGroup: (group: Group) => void;
  onMoveGroup: (id: string, delta: number) => void;
  onDeleteTemplate: (template: Template) => void;
  onBackup: () => void;
  onNotify: (kind: "ok" | "error", text: string) => void;
}

const ACCENTS = [
  { name: "Синий", value: "#6c8cff" },
  { name: "Фиолетовый", value: "#8f6cff" },
  { name: "Зелёный", value: "#37d67a" },
  { name: "Оранжевый", value: "#f5a544" },
  { name: "Розовый", value: "#f56cae" },
];

function errorText(error: unknown): string {
  return typeof error === "string"
    ? error
    : error instanceof Error
      ? error.message
      : String(error);
}

interface ColorItem {
  id: string;
  name: string;
  color: string;
}

interface ColorRowProps<T extends ColorItem> {
  item: T;
  index: number;
  total: number;
  usage: number;
  onSave: (item: T) => void;
  onDelete: (item: T) => void;
  onMove: (id: string, delta: number) => void;
}

function ColorRow<T extends ColorItem>({
  item,
  index,
  total,
  usage,
  onSave,
  onDelete,
  onMove,
}: ColorRowProps<T>) {
  const [name, setName] = useState(item.name);

  useEffect(() => setName(item.name), [item.name]);

  const commit = () => {
    const trimmed = name.trim();
    if (trimmed && trimmed !== item.name) {
      onSave({ ...item, name: trimmed });
    } else {
      setName(item.name);
    }
  };

  const usageLabel =
    usage === 1 ? "1 запись" : usage < 5 ? `${usage} записи` : `${usage} записей`;

  return (
    <div className="status-row">
      <input
        type="color"
        className="color-input"
        value={item.color}
        title="Цвет"
        onChange={(event) => onSave({ ...item, color: event.target.value })}
      />
      <input
        className="inline-input"
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            setName(item.name);
            event.currentTarget.blur();
          }
        }}
      />
      <span className="status-usage">{usageLabel}</span>
      <div className="status-tools">
        <button
          type="button"
          className="icon-btn tiny"
          disabled={index === 0}
          aria-label="Выше"
          onClick={() => onMove(item.id, -1)}
        >
          <IconChevronUp size={13} />
        </button>
        <button
          type="button"
          className="icon-btn tiny"
          disabled={index === total - 1}
          aria-label="Ниже"
          onClick={() => onMove(item.id, 1)}
        >
          <IconChevronDown size={13} />
        </button>
        <button
          type="button"
          className="icon-btn tiny"
          aria-label="Удалить"
          onClick={() => onDelete(item)}
        >
          <IconTrash size={13} />
        </button>
      </div>
    </div>
  );
}

export function SettingsModal({
  open,
  store,
  dataPath,
  autostart,
  accent,
  onAccent,
  theme,
  onTheme,
  onClose,
  onToggleAutostart,
  onSaveStatus,
  onDeleteStatus,
  onMoveStatus,
  onSaveGroup,
  onDeleteGroup,
  onMoveGroup,
  onDeleteTemplate,
  onBackup,
  onNotify,
}: SettingsModalProps) {
  const [contextMenu, setContextMenu] = useState(false);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const [appConfig, setAppConfig] = useState<AppConfigInfo | null>(null);
  const [yandex, setYandex] = useState<YandexStatus | null>(null);
  const [restartNeeded, setRestartNeeded] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [updateRepo, setUpdateRepo] = useState("");
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateDownloaded, setUpdateDownloaded] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (isTauri) {
      api
        .contextMenuStatus()
        .then(setContextMenu)
        .catch(() => undefined);
    }
    api
      .storageInfo()
      .then(setStorage)
      .catch((error) => onNotify("error", errorText(error)));
    api
      .appConfig()
      .then((info) => {
        setAppConfig(info);
        setUpdateRepo(info.updateRepo);
      })
      .catch((error) => onNotify("error", errorText(error)));
    api
      .yandexStatus()
      .then(setYandex)
      .catch(() => undefined);
    setRestartNeeded(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function toggleContextMenu(enabled: boolean) {
    if (!isTauri) return;
    try {
      const state = await api.setContextMenu(enabled);
      setContextMenu(state);
      onNotify(
        "ok",
        state
          ? "Пункт «Добавить в Хаб» включён"
          : "Пункт контекстного меню отключён",
      );
    } catch (error) {
      onNotify("error", errorText(error));
    }
  }

  async function changeStorage() {
    const folder = await pickFolder();
    if (!folder) return;
    try {
      const info = await api.storageSetRoot(folder);
      setStorage(info);
      onNotify("ok", "Папка хранилища изменена");
    } catch (error) {
      onNotify("error", errorText(error));
    }
  }

  async function openStorage() {
    if (!storage) return;
    try {
      await api.openInExplorer(storage.root);
    } catch (error) {
      onNotify("error", errorText(error));
    }
  }

  async function applyDataDir(path: string) {
    setSyncBusy(true);
    try {
      const info = await api.setDataDir(path);
      setAppConfig(info);
      setRestartNeeded(true);
      onNotify("ok", "База перенесена. Перезапустите Хаб.");
      setYandex(await api.yandexStatus());
    } catch (error) {
      onNotify("error", errorText(error));
    } finally {
      setSyncBusy(false);
    }
  }

  async function enableSync() {
    await applyDataDir("%USERPROFILE%\\YandexDisk\\HubApp");
  }

  async function chooseDataDir() {
    const folder = await pickFolder();
    if (folder) await applyDataDir(folder);
  }

  async function openDataFolder() {
    if (!appConfig) return;
    try {
      await api.openInExplorer(appConfig.dataDir);
    } catch (error) {
      onNotify("error", errorText(error));
    }
  }

  async function refreshYandex() {
    try {
      setYandex(await api.yandexStatus());
    } catch (error) {
      onNotify("error", errorText(error));
    }
  }

  async function shareProgram() {
    const folder = await pickFolder();
    if (!folder) return;
    try {
      const path = await api.shareApp(folder);
      onNotify("ok", `Чистая копия: ${path}`);
    } catch (error) {
      onNotify("error", errorText(error));
    }
  }

  async function restartApp() {
    try {
      await api.restartApp();
    } catch {
      // приложение завершается — ответ может не дойти
    }
  }

  async function saveRepo() {
    try {
      const info = await api.setUpdateRepo(updateRepo);
      setAppConfig(info);
      setUpdateInfo(null);
      setUpdateDownloaded(false);
      onNotify("ok", "Репозиторий сохранён");
    } catch (error) {
      onNotify("error", errorText(error));
    }
  }

  async function checkUpdates() {
    setUpdateBusy(true);
    setUpdateInfo(null);
    setUpdateDownloaded(false);
    try {
      const info = await api.checkUpdate();
      setUpdateInfo(info);
      onNotify(
        "ok",
        info.available
          ? `Доступна версия ${info.version}`
          : "Установлена последняя версия",
      );
    } catch (error) {
      onNotify("error", errorText(error));
    } finally {
      setUpdateBusy(false);
    }
  }

  async function downloadUpdate() {
    if (!updateInfo?.url) return;
    setUpdateBusy(true);
    try {
      await api.downloadUpdate(
        updateInfo.url,
        updateInfo.shaUrl,
        updateInfo.size,
      );
      setUpdateDownloaded(true);
      onNotify(
        "ok",
        "Обновление скачано. Перезапустите Хаб для установки.",
      );
    } catch (error) {
      onNotify("error", errorText(error));
    } finally {
      setUpdateBusy(false);
    }
  }

  async function applyUpdate() {
    const message =
      "Хаб закроется, установит обновление и запустится снова. Продолжить?";
    const approved = isTauri
      ? await confirmDialog(message, {
          title: "Обновление",
          kind: "warning",
        })
      : window.confirm(message);
    if (!approved) return;

    try {
      await api.applyUpdate();
    } catch {
      // приложение завершается для замены exe
    }
  }

  return (
    <Modal open={open} onClose={onClose} width={640}>
      <div className="settings">
        <header className="modal-head">
          <div>
            <h2>Настройки</h2>
            <p>Запуск, интеграция, хранилище и данные</p>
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

        <section className="detail-section">
          <div className="section-head">
            <h3>Запуск</h3>
          </div>
          <label className={`switch-row${isTauri ? "" : " disabled"}`}>
            <span className="switch">
              <input
                type="checkbox"
                checked={autostart}
                disabled={!isTauri}
                onChange={(event) =>
                  onToggleAutostart(event.target.checked)
                }
              />
              <span className="track" />
            </span>
            <span className="switch-label">
              <IconPower size={14} />
              Запускать Хаб при входе в Windows
            </span>
          </label>
          <p className="settings-note">
            {isTauri
              ? "Автозапуск привязывается к текущему пути exe. Если перенести файл, включите его заново."
              : "Доступно только в собранном приложении."}
          </p>
        </section>

        <section className="detail-section">
          <h3>Интеграция с Windows</h3>
          <label className={`switch-row${isTauri ? "" : " disabled"}`}>
            <span className="switch">
              <input
                type="checkbox"
                checked={contextMenu}
                disabled={!isTauri}
                onChange={(event) =>
                  void toggleContextMenu(event.target.checked)
                }
              />
              <span className="track" />
            </span>
            <span className="switch-label">
              <IconLayers size={14} />
              Добавлять в Хаб из контекстного меню
            </span>
          </label>
          <p className="settings-note">
            {isTauri
              ? "Правый клик по exe или папке → «Добавить в Хаб». В Windows 11 пункт может быть в «Показать дополнительные параметры»."
              : "Доступно только в собранном приложении."}
          </p>
        </section>

        <section className="detail-section">
          <div className="section-head">
            <h3>Тема</h3>
            <span className="muted-note">Оформление</span>
          </div>
          <div className="segmented">
            {[
              ["dark", "Тёмная"],
              ["light", "Светлая"],
              ["system", "Системная"],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={theme === value ? "active" : ""}
                onClick={() => onTheme(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="settings-note">
            «Системная» следует оформлению Windows.
          </p>
        </section>

        <section className="detail-section">
          <div className="section-head">
            <h3>Внешний вид</h3>
            <span className="muted-note">Акцентный цвет</span>
          </div>
          <div className="accent-picker">
            {ACCENTS.map((item) => (
              <button
                key={item.value}
                type="button"
                className={`accent-swatch${
                  accent.toLowerCase() === item.value ? " active" : ""
                }`}
                style={{ background: item.value }}
                title={item.name}
                aria-label={`Акцент: ${item.name}`}
                onClick={() => onAccent(item.value)}
              />
            ))}
            <label className="accent-custom" title="Свой цвет">
              <input
                type="color"
                value={accent || "#6c8cff"}
                aria-label="Свой акцентный цвет"
                onChange={(event) => onAccent(event.target.value)}
              />
            </label>
          </div>
          <p className="settings-note">
            Цвет применяется к кнопкам, активным фильтрам, фокусу и
            подсветке.
          </p>
        </section>

        <section className="detail-section">
          <div className="section-head">
            <h3>Статусы</h3>
            <span className="muted-note">
              Порядок меняется стрелками
            </span>
          </div>

          <div className="status-rows">
            {store.statuses.map((status, index) => (
              <ColorRow
                key={status.id}
                item={status}
                index={index}
                total={store.statuses.length}
                usage={
                  store.entries.filter(
                    (entry) => entry.statusId === status.id,
                  ).length
                }
                onSave={(next) => void onSaveStatus(next)}
                onDelete={onDeleteStatus}
                onMove={onMoveStatus}
              />
            ))}
          </div>

          <button
            type="button"
            className="btn ghost add-status"
            onClick={() =>
              void onSaveStatus({
                id: "",
                name: "Новый статус",
                color: "#8b909a",
              })
            }
          >
            <IconPlus size={14} />
            Добавить статус
          </button>
        </section>

        <section className="detail-section">
          <div className="section-head">
            <h3>Группы</h3>
            <span className="muted-note">Коллекции записей</span>
          </div>

          {store.groups.length === 0 ? (
            <p className="muted-note">
              Пока нет групп. Создайте коллекцию — например, «Работа» или
              «Игры».
            </p>
          ) : (
            <div className="status-rows">
              {store.groups.map((group, index) => (
                <ColorRow
                  key={group.id}
                  item={group}
                  index={index}
                  total={store.groups.length}
                  usage={
                    store.entries.filter(
                      (entry) => entry.groupId === group.id,
                    ).length
                  }
                  onSave={(next) => void onSaveGroup(next)}
                  onDelete={onDeleteGroup}
                  onMove={onMoveGroup}
                />
              ))}
            </div>
          )}

          <button
            type="button"
            className="btn ghost add-status"
            onClick={() =>
              void onSaveGroup({
                id: "",
                name: "Новая группа",
                color: "#6c8cff",
              })
            }
          >
            <IconPlus size={14} />
            Добавить группу
          </button>
        </section>

        <section className="detail-section">
          <div className="section-head">
            <h3>Шаблоны</h3>
            <span className="muted-note">Готовые наборы полей</span>
          </div>

          {store.templates.length === 0 ? (
            <p className="muted-note">
              Шаблон создаётся при добавлении записи — поставьте галочку
              «Сохранить как шаблон карточки».
            </p>
          ) : (
            <div className="template-rows">
              {store.templates.map((template) => (
                <div className="template-row" key={template.id}>
                  <div className="template-main">
                    <span className="template-name">{template.name}</span>
                    <span className="template-meta">
                      {template.kind === "folder"
                        ? "Папка"
                        : "Приложение"}
                      {template.tags.length > 0
                        ? ` · ${template.tags.join(", ")}`
                        : ""}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="icon-btn tiny"
                    aria-label="Удалить шаблон"
                    onClick={() => onDeleteTemplate(template)}
                  >
                    <IconTrash size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="detail-section">
          <div className="section-head">
            <h3>Хранилище</h3>
            {storage?.yandex && (
              <span className="yandex-badge">Яндекс.Диск</span>
            )}
          </div>
          <p className="settings-note">
            Файлы лежат в выбранной папке. Если это папка Яндекс.Диска,
            синхронизацию делает его клиент.
          </p>
          <div className="data-path">
            <IconStorage size={15} />
            <code title={storage?.root}>{storage?.root ?? "Загрузка…"}</code>
          </div>
          {storage && (
            <p className="settings-note">
              {storage.files} файлов · {formatBytes(storage.totalBytes)}{" "}
              занято · {formatBytes(storage.freeBytes)} свободно
            </p>
          )}
          <div className="settings-actions">
            <button
              type="button"
              className="btn ghost"
              onClick={() => void changeStorage()}
            >
              <IconFolder size={14} />
              Изменить папку
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={!storage}
              onClick={() => void openStorage()}
            >
              <IconStorage size={14} />
              Открыть папку
            </button>
          </div>
        </section>

        <section className="detail-section">
          <div className="section-head">
            <h3>Синхронизация</h3>
            {appConfig?.cloud && (
              <span className="yandex-badge">Яндекс.Диск</span>
            )}
          </div>
          <p className="settings-note">
            {appConfig?.cloud
              ? "База лежит в папке Яндекс.Диска. Клиент синхронизирует её между ПК."
              : "База хранится локально. Включите синхронизацию, чтобы открывать записи на другом ПК."}
          </p>
          <div className="data-path">
            <IconDatabase size={15} />
            <code title={appConfig?.dataPath}>
              {appConfig?.dataPath ?? dataPath}
            </code>
          </div>

          {appConfig?.cloud && yandex && (
            <div
              className={`sync-status${yandex.running ? " ok" : " warning"}`}
            >
              <span className="sync-dot" />
              <span>
                {yandex.running
                  ? "Клиент Яндекс.Диска запущен"
                  : "Клиент Яндекс.Диска не запущен"}
              </span>
              <span className="sync-sep">·</span>
              <span>
                {yandex.lastModified
                  ? `изменён ${formatDate(yandex.lastModified)}`
                  : "файл ещё не создан"}
              </span>
            </div>
          )}

          {appConfig?.cloud && yandex && yandex.conflicts.length > 0 && (
            <>
              <p className="settings-note warning-text">
                Конфликтные копии: {yandex.conflicts.length}. Проверьте
                файлы в папке данных.
              </p>
              <div className="conflict-list">
                {yandex.conflicts.slice(0, 3).map((name) => (
                  <code key={name}>{name}</code>
                ))}
              </div>
            </>
          )}

          <div className="settings-actions">
            {!appConfig?.cloud && (
              <button
                type="button"
                className="btn primary"
                disabled={syncBusy || !appConfig}
                onClick={() => void enableSync()}
              >
                <IconStorage size={14} />
                Включить синхронизацию
              </button>
            )}
            <button
              type="button"
              className="btn ghost"
              disabled={syncBusy}
              onClick={() => void chooseDataDir()}
            >
              <IconFolder size={14} />
              Изменить папку
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={!appConfig}
              onClick={() => void openDataFolder()}
            >
              <IconFolder size={14} />
              Открыть папку
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => void refreshYandex()}
            >
              <IconRefresh size={14} />
              Проверить
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => void shareProgram()}
            >
              <IconShare size={14} />
              Поделиться
            </button>
            <button type="button" className="btn ghost" onClick={onBackup}>
              <IconDatabase size={14} />
              Резервная копия
            </button>
          </div>

          {restartNeeded && (
            <div className="restart-banner">
              <span>
                Чтобы применить новую папку данных, перезапустите Хаб.
              </span>
              <button
                type="button"
                className="btn primary small"
                onClick={() => void restartApp()}
              >
                <IconRefresh size={14} />
                Перезапустить
              </button>
            </div>
          )}
        </section>

        <section className="detail-section">
          <div className="section-head">
            <h3>Обновления</h3>
            <span className="muted-note">GitHub Releases</span>
          </div>
          <p className="settings-note">
            Укажите репозиторий и опубликуйте релиз с файлом{" "}
            <code>Hub.exe</code> в assets. Если добавить{" "}
            <code>Hub.exe.sha256</code>, контрольная сумма проверится
            автоматически.
          </p>
          <div className="input-row">
            <input
              value={updateRepo}
              onChange={(event) => setUpdateRepo(event.target.value)}
              placeholder="owner/repo"
              spellCheck={false}
            />
            <button
              type="button"
              className="btn ghost"
              onClick={() => void saveRepo()}
            >
              Сохранить
            </button>
          </div>
          <div className="update-actions">
            <button
              type="button"
              className="btn primary"
              disabled={updateBusy || !updateRepo.trim()}
              onClick={() => void checkUpdates()}
            >
              <IconRefresh size={14} />
              {updateBusy ? "Проверка…" : "Проверить обновления"}
            </button>
            <span className="muted-note">
              Текущая версия: {appConfig?.version ?? "0.6.0"}
            </span>
          </div>
          {updateInfo && (
            <div className="update-result">
              {updateInfo.available ? (
                <>
                  <div className="update-version">
                    Доступна версия <b>{updateInfo.version}</b>
                    {updateInfo.size > 0 &&
                      ` · ${formatBytes(updateInfo.size)}`}
                  </div>
                  {updateInfo.notes && (
                    <pre className="update-notes">{updateInfo.notes}</pre>
                  )}
                  {updateInfo.url ? (
                    updateDownloaded ? (
                      <button
                        type="button"
                        className="btn primary"
                        onClick={() => void applyUpdate()}
                      >
                        <IconRefresh size={14} />
                        Перезапустить и установить
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn primary"
                        disabled={updateBusy}
                        onClick={() => void downloadUpdate()}
                      >
                        <IconUpload size={14} />
                        {updateBusy ? "Скачивание…" : "Скачать"}
                      </button>
                    )
                  ) : (
                    <p className="settings-note warning-text">
                      В релизе нет файла Hub.exe — добавьте его в assets.
                    </p>
                  )}
                </>
              ) : (
                <p className="settings-note">
                  Установлена последняя версия (
                  {updateInfo.currentVersion}).
                </p>
              )}
            </div>
          )}
        </section>

        <section className="detail-section about">
          <div className="section-head">
            <h3>О приложении</h3>
            <span className="muted-note">
              <IconLayers size={12} /> {appConfig?.version ?? "0.6.0"}
            </span>
          </div>
          <div className="about-grid">
            <span>Версия</span>
            <b>{appConfig?.version ?? "0.6.0"}</b>
            <span>Сборка</span>
            <b>{isTauri ? "Tauri · portable" : "Браузер · демо-режим"}</b>
            <span>Хранилище</span>
            <b>data.json</b>
          </div>
        </section>

        <footer className="modal-foot">
          <button type="button" className="btn primary" onClick={onClose}>
            Готово
          </button>
        </footer>
      </div>
    </Modal>
  );
}

