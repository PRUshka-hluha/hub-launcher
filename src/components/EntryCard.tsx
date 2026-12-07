import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Entry, Group, ProcStat, Status } from "../types";
import { formatBytes, formatUptime, hexAlpha } from "../utils";
import { EntryGlyph } from "./EntryGlyph";
import {
  IconApp,
  IconFolder,
  IconMore,
  IconPencil,
  IconPlay,
  IconShield,
  IconStar,
  IconStop,
  IconTerminal,
  IconTrash,
} from "./Icons";

interface EntryCardProps {
  entry: Entry;
  status: Status | undefined;
  group: Group | undefined;
  stat: ProcStat | undefined;
  running: boolean;
  onOpen: () => void;
  onLaunch: () => void;
  onToggleFavorite: () => void;
  onEdit: () => void;
  onReveal: () => void;
  onTerminal: () => void;
  onDelete: () => void;
}

export function EntryCard({
  entry,
  status,
  group,
  stat,
  running,
  onOpen,
  onLaunch,
  onToggleFavorite,
  onEdit,
  onReveal,
  onTerminal,
  onDelete,
}: EntryCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: MouseEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  const accent = status?.color ?? "#6c8cff";
  const launchLabel = entry.kind === "folder" ? "Открыть" : "Запустить";

  return (
    <article
      className={`card${running ? " is-running" : ""}`}
      style={
        {
          "--card-accent": accent,
          backgroundImage: `radial-gradient(130% 120% at 100% 0%, ${hexAlpha(
            accent,
            0.09,
          )}, transparent 58%), linear-gradient(180deg, var(--card-bg-1) 0%, var(--card-bg-2) 100%)`,
        } as CSSProperties
      }
      onClick={onOpen}
    >
      <div className="card-top">
        <div
          className="entry-icon"
          style={{
            background: hexAlpha(accent, 0.14),
            color: accent,
            borderColor: hexAlpha(accent, 0.22),
          }}
        >
          <EntryGlyph entry={entry} />
        </div>

        <div className="card-titles">
          <h3 title={entry.name}>{entry.name}</h3>
          <div className="card-meta">
            <span className="kind-badge">
              {entry.kind === "folder" ? (
                <IconFolder size={11} />
              ) : (
                <IconApp size={11} />
              )}
              {entry.kind === "folder" ? "Папка" : "Приложение"}
            </span>
            {group && (
              <span className="group-chip">
                <i style={{ background: group.color }} />
                {group.name}
              </span>
            )}
            {entry.runAsAdmin && (
              <span className="admin-chip" title="Запуск от имени администратора">
                <IconShield size={10} />
                Админ
              </span>
            )}
            {running && (
              <span className="running-pill">
                <span className="pulse" />
                Работает
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          className={`icon-btn star${entry.favorite ? " is-fav" : ""}`}
          aria-label={
            entry.favorite ? "Убрать из избранного" : "Добавить в избранное"
          }
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite();
          }}
        >
          <IconStar size={16} filled={entry.favorite} />
        </button>
      </div>

      <p className={`card-desc${entry.description ? "" : " empty"}`}>
        {entry.description || "Без описания"}
      </p>

      {entry.tags.length > 0 && (
        <div className="tags">
          {entry.tags.slice(0, 4).map((tag) => (
            <span className="tag" key={tag}>
              #{tag}
            </span>
          ))}
        </div>
      )}

      {running && stat && (
        <div className="proc-line">
          <span className="proc-live" />
          <span>CPU {stat.cpu.toFixed(1)}%</span>
          <span className="proc-sep">·</span>
          <span>{formatBytes(stat.memory)}</span>
          <span className="proc-sep">·</span>
          <span>{formatUptime(stat.uptime)}</span>
        </div>
      )}

      <div className="card-foot">
        <button
          type="button"
          className={`btn play-btn${
            running ? (entry.runAsAdmin ? " ghost" : " danger") : ""
          }`}
          disabled={running && entry.runAsAdmin}
          title={
            running && entry.runAsAdmin
              ? "Запущено от администратора — остановить нельзя"
              : undefined
          }
          onClick={(event) => {
            event.stopPropagation();
            onLaunch();
          }}
        >
          {running ? (
            entry.runAsAdmin ? (
              <IconShield size={12} />
            ) : (
              <IconStop size={12} />
            )
          ) : (
            <IconPlay size={12} />
          )}
          {running
            ? entry.runAsAdmin
              ? "Не остановить"
              : "Остановить"
            : launchLabel}
        </button>

        <div className="foot-right">
          {status && (
            <span
              className="pill"
              style={{
                color: accent,
                background: hexAlpha(accent, 0.1),
                borderColor: hexAlpha(accent, 0.22),
              }}
            >
              <i style={{ background: accent }} />
              {status.name}
            </span>
          )}

          <div className="menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="icon-btn"
              aria-label="Действия"
              onClick={(event) => {
                event.stopPropagation();
                setMenuOpen((value) => !value);
              }}
            >
              <IconMore size={16} />
            </button>

            {menuOpen && (
              <div
                className="menu"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onEdit();
                  }}
                >
                  <IconPencil size={14} />
                  Изменить
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onTerminal();
                  }}
                >
                  <IconTerminal size={14} />
                  Терминал здесь
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onReveal();
                  }}
                >
                  <IconFolder size={14} />
                  {entry.kind === "folder"
                    ? "Открыть папку"
                    : "Показать в проводнике"}
                </button>
                <div className="menu-sep" />
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete();
                  }}
                >
                  <IconTrash size={14} />
                  Удалить
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
