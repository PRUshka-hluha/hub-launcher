import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { isTauri } from "../env";
import { fileTone } from "../fileTypes";
import { renderPdfPreview } from "../pdf";
import type { StorageFile } from "../types";

interface FileThumbProps {
  file: StorageFile;
}

const cache = new Map<string, string | null>();
const pdfQueue: Array<() => void> = [];
let activePdfTasks = 0;

function runPdfTask<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activePdfTasks += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activePdfTasks -= 1;
          pdfQueue.shift()?.();
        });
    };

    if (activePdfTasks < 2) {
      start();
    } else {
      pdfQueue.push(start);
    }
  });
}

export function FileThumb({ file }: FileThumbProps) {
  const key = `${file.path}|${file.modified}`;
  const [src, setSrc] = useState<string | null>(cache.get(key) ?? null);
  const [done, setDone] = useState(cache.has(key));
  const [visible, setVisible] = useState(false);
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = holder.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "250px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setSrc(cache.get(key) ?? null);
    setDone(cache.has(key));
  }, [key]);

  useEffect(() => {
    if (!visible || done || !isTauri) return;

    let alive = true;
    const load = async () => {
      try {
        let data: string;
        if (file.ext === "pdf") {
          const base64 = await api.storageFileData(file.path);
          data = await runPdfTask(() => renderPdfPreview(base64, 0.55));
        } else {
          data = await api.fileThumbnail(file.path, 360, true);
        }

        const value = data || null;
        cache.set(key, value);
        if (alive) {
          setSrc(value);
          setDone(true);
        }
      } catch {
        cache.set(key, null);
        if (alive) setDone(true);
      }
    };

    void load();
    return () => {
      alive = false;
    };
  }, [visible, done, key, file.path, file.ext]);

  return (
    <div
      className={`file-thumb${file.ext === "pdf" ? " pdf" : ""}`}
      ref={holder}
    >
      {src ? (
        <img src={src} alt="" draggable={false} loading="lazy" />
      ) : (
        <span className={`file-icon ${fileTone(file.ext)}`}>
          {file.ext ? file.ext.slice(0, 4).toUpperCase() : "FILE"}
        </span>
      )}
    </div>
  );
}
