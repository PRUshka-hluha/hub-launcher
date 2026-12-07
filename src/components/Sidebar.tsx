import type { ReactNode } from "react";
import type { Filter, Store } from "../types";
import {
  IconBook,
  IconCheck,
  IconLayers,
  IconPlus,
  IconSettings,
  IconStar,
  IconStorage,
} from "./Icons";

interface SidebarProps {
  store: Store;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  onNew: () => void;
  onSettings: () => void;
  onStorage: () => void;
  storageActive: boolean;
  onSubjects: () => void;
  subjectsActive: boolean;
  runningCount: number;
  demo: boolean;
}

interface NavItemProps {
  active: boolean;
  icon: ReactNode;
  label: string;
  count?: number;
  onClick: () => void;
}

function NavItem({ active, icon, label, count, onClick }: NavItemProps) {
  return (
    <button
      type="button"
      className={`nav-item${active ? " active" : ""}`}
      onClick={onClick}
    >
      <span className="nav-ic">{icon}</span>
      <span className="nav-label">{label}</span>
      {count !== undefined && count > 0 && (
        <span className="nav-count">{count}</span>
      )}
    </button>
  );
}

export function Sidebar({
  store,
  filter,
  onFilter,
  onNew,
  onSettings,
  onStorage,
  storageActive,
  onSubjects,
  subjectsActive,
  runningCount,
  demo,
}: SidebarProps) {
  const dashboardActive = !storageActive && !subjectsActive;
  const openTasks = store.tasks.filter((t) => !t.done).length;
  const favorites = store.entries.filter((e) => e.favorite).length;
  const statusCount = (id: string) =>
    store.entries.filter((e) => e.statusId === id).length;

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">Х</div>
        <div className="brand-text">
          <span className="brand-name">Хаб</span>
          <span className="brand-sub">лаунчер</span>
        </div>
      </div>

      <button type="button" className="btn primary new-btn" onClick={onNew}>
        <IconPlus size={15} />
        Новая запись
      </button>

      <nav className="nav">
        <NavItem
          active={dashboardActive && filter.type === "all"}
          icon={<IconLayers size={16} />}
          label="Все записи"
          count={store.entries.length}
          onClick={() => onFilter({ type: "all" })}
        />
        <NavItem
          active={dashboardActive && filter.type === "favorites"}
          icon={<IconStar size={16} />}
          label="Избранное"
          count={favorites}
          onClick={() => onFilter({ type: "favorites" })}
        />
        <NavItem
          active={dashboardActive && filter.type === "tasks"}
          icon={<IconCheck size={16} />}
          label="Задачи"
          count={openTasks}
          onClick={() => onFilter({ type: "tasks" })}
        />
        <NavItem
          active={subjectsActive}
          icon={<IconBook size={16} />}
          label="Предметы"
          count={store.subjects.length}
          onClick={onSubjects}
        />
        <NavItem
          active={storageActive}
          icon={<IconStorage size={16} />}
          label="Хранилище"
          onClick={onStorage}
        />
      </nav>

      <div className="side-section">
        <div className="side-heading">Статусы</div>
        <div className="status-list">
          {store.statuses.map((status) => {
            const count = statusCount(status.id);
            const active =
              dashboardActive &&
              filter.type === "status" &&
              filter.id === status.id;
            return (
              <button
                type="button"
                key={status.id}
                className={`nav-item status-item${active ? " active" : ""}`}
                onClick={() =>
                  onFilter({ type: "status", id: status.id })
                }
              >
                <span
                  className="status-dot"
                  style={{ background: status.color }}
                />
                <span className="nav-label">{status.name}</span>
                {count > 0 && <span className="nav-count">{count}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {store.groups.length > 0 && (
        <div className="side-section">
          <div className="side-heading">Группы</div>
          <div className="group-list">
            {store.groups.map((group) => {
              const count = store.entries.filter(
                (entry) => entry.groupId === group.id,
              ).length;
              const active =
                dashboardActive &&
                filter.type === "group" &&
                filter.id === group.id;
              return (
                <button
                  type="button"
                  key={group.id}
                  className={`nav-item group-item${active ? " active" : ""}`}
                  onClick={() => onFilter({ type: "group", id: group.id })}
                >
                  <span
                    className="status-dot"
                    style={{ background: group.color }}
                  />
                  <span className="nav-label">{group.name}</span>
                  {count > 0 && <span className="nav-count">{count}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="side-foot">
        <button type="button" className="nav-item" onClick={onSettings}>
          <span className="nav-ic">
            <IconSettings size={16} />
          </span>
          <span className="nav-label">Настройки</span>
        </button>
        <div className="side-version">
          <span>Хаб 0.7.0</span>
          {demo && <span className="demo-badge">демо</span>}
          {runningCount > 0 && (
            <span className="side-running">
              <span className="pulse" />
              {runningCount}
            </span>
          )}
        </div>
      </div>
    </aside>
  );
}



