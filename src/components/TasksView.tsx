import { useMemo, useState } from "react";
import type { Store, Task } from "../types";
import { formatDate } from "../utils";
import { IconCheck, IconTrash } from "./Icons";

interface TasksViewProps {
  store: Store;
  search: string;
  onToggle: (task: Task) => void;
  onDelete: (task: Task) => void;
  onOpenEntry: (id: string) => void;
  onOpenSubject: (id: string) => void;
}

type Tab = "open" | "done" | "all";

export function TasksView({
  store,
  search,
  onToggle,
  onDelete,
  onOpenEntry,
  onOpenSubject,
}: TasksViewProps) {
  const [tab, setTab] = useState<Tab>("open");

  const entryName = (id: string) =>
    store.entries.find((entry) => entry.id === id)?.name ?? "Без записи";
  const subjectName = (id: string) =>
    store.subjects.find((subject) => subject.id === id)?.name ??
    "Без предмета";

  const tasks = useMemo(() => {
    let list = [...store.tasks];
    if (tab === "open") list = list.filter((task) => !task.done);
    if (tab === "done") list = list.filter((task) => task.done);

    const query = search.trim().toLowerCase();
    if (query) {
      list = list.filter((task) => {
        const source = task.entryId
          ? entryName(task.entryId)
          : task.subjectId
            ? subjectName(task.subjectId)
            : "";
        return [task.text, source].join(" ").toLowerCase().includes(query);
      });
    }

    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, tab, search]);

  return (
    <div className="tasks-view">
      <div className="segmented compact">
        <button
          type="button"
          className={tab === "open" ? "active" : ""}
          onClick={() => setTab("open")}
        >
          Открытые
        </button>
        <button
          type="button"
          className={tab === "done" ? "active" : ""}
          onClick={() => setTab("done")}
        >
          Выполненные
        </button>
        <button
          type="button"
          className={tab === "all" ? "active" : ""}
          onClick={() => setTab("all")}
        >
          Все
        </button>
      </div>

      {tasks.length === 0 ? (
        <div className="empty-state small">
          <div className="empty-icon">
            <IconCheck size={22} />
          </div>
          <h3>Задач пока нет</h3>
          <p>Добавляйте задачи в карточке записи — они соберутся здесь.</p>
        </div>
      ) : (
        <div className="task-board">
          {tasks.map((task) => (
            <div className={`task board${task.done ? " done" : ""}`} key={task.id}>
              <button
                type="button"
                className={`task-check${task.done ? " checked" : ""}`}
                aria-label={task.done ? "Вернуть в работу" : "Выполнено"}
                onClick={() => onToggle(task)}
              >
                {task.done && <IconCheck size={11} />}
              </button>
              <div className="task-main">
                <span className="task-text">{task.text}</span>
                <div className="task-meta">
                  <button
                    type="button"
                    className="entry-chip"
                    disabled={!task.entryId && !task.subjectId}
                    onClick={() => {
                      if (task.entryId) onOpenEntry(task.entryId);
                      else if (task.subjectId) {
                        onOpenSubject(task.subjectId);
                      }
                    }}
                  >
                    {task.entryId
                      ? entryName(task.entryId)
                      : task.subjectId
                        ? subjectName(task.subjectId)
                        : "Без источника"}
                  </button>
                  <span className="task-date">{formatDate(task.createdAt)}</span>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn tiny task-delete"
                aria-label="Удалить задачу"
                onClick={() => onDelete(task)}
              >
                <IconTrash size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
