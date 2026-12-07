import { useEffect, useState } from "react";
import { api } from "../api";
import type { Entry } from "../types";
import { IconFolder, IconTerminal } from "./Icons";

const iconCache = new Map<string, string | null>();

async function loadIcon(path: string, size: number): Promise<string | null> {
  const key = `${path}|${size}`;
  if (iconCache.has(key)) return iconCache.get(key) ?? null;

  try {
    const data = await api.fileThumbnail(path, size, false);
    const value = data || null;
    iconCache.set(key, value);
    return value;
  } catch {
    iconCache.set(key, null);
    return null;
  }
}

interface EntryGlyphProps {
  entry: Entry;
  glyphSize?: number;
  iconSize?: number;
}

export function EntryGlyph({
  entry,
  glyphSize = 19,
  iconSize = 48,
}: EntryGlyphProps) {
  const [icon, setIcon] = useState<string | null>(null);
  const isScript = /\.(bat|cmd|ps1)$/i.test(entry.path);

  useEffect(() => {
    let alive = true;
    setIcon(null);
    if (entry.kind === "folder" || isScript) return;

    void loadIcon(entry.path, iconSize).then((value) => {
      if (alive) setIcon(value);
    });

    return () => {
      alive = false;
    };
  }, [entry.path, entry.kind, isScript, iconSize]);

  if (entry.kind === "folder") {
    return <IconFolder size={glyphSize} />;
  }
  if (isScript) {
    return <IconTerminal size={glyphSize} />;
  }
  if (icon) {
    return (
      <img
        className="entry-glyph-image"
        src={icon}
        alt=""
        draggable={false}
      />
    );
  }
  return <>{entry.name.charAt(0).toUpperCase() || "?"}</>;
}
