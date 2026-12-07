import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  variant?: "center" | "drawer";
  width?: number;
}

export function Modal({
  open,
  onClose,
  children,
  variant = "center",
  width,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className={`overlay ${variant === "drawer" ? "overlay-drawer" : ""}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`modal ${variant === "drawer" ? "drawer" : ""}`}
        style={width ? { width } : undefined}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
