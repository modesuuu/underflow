"use client";

import { useEffect } from "react";
import { Icon } from "@/components/ui/Icon";
import { useLanguage } from "@/lib/i18n/LanguageProvider";

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** While the confirmed action runs: buttons lock, Escape and
   *  backdrop stop cancelling, confirm shows busyLabel. */
  busy?: boolean;
  busyLabel?: string;
}

/**
 * Confirmation for the inbox's destructive actions — a direct
 * build of Figma Frame 581 (the modal drawn next to the Inbox
 * frame): white card, radius 24, padding 24, red alert-circle
 * beside the title, a neutral gray Cancel pill and a red
 * (#ff383c) confirm pill. Backdrop click and Escape cancel; the
 * safe action (Cancel) takes initial focus so Enter never
 * destroys by accident.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
  busy = false,
  busyLabel,
}: ConfirmDialogProps) {
  const { t } = useLanguage();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      aria-busy={busy}
      onClick={busy ? undefined : onCancel}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="flex w-full max-w-[320px] flex-col gap-4 rounded-lg bg-surface p-6 shadow-xl"
      >
        <div className="flex items-center gap-2">
          <Icon
            name="error-circle"
            size={24}
            className="shrink-0 text-badge"
          />
          <h3 className="text-lg font-bold text-ink">{title}</h3>
        </div>
        <p className="text-sm text-muted">{description}</p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={onCancel}
            className="cursor-pointer rounded-md bg-bg px-4 py-2 text-sm font-medium text-muted transition-colors hover:bg-line/50 disabled:cursor-wait disabled:opacity-60"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="cursor-pointer rounded-md bg-badge px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-85 disabled:cursor-wait disabled:opacity-60"
          >
            {busy ? (busyLabel ?? confirmLabel) : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
