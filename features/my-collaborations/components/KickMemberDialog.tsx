"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { isKickMessageValid } from "@/features/collaborations/api";

// Same 767px query as the planner's useIsNarrow, but this copy
// reads matchMedia synchronously in the initializer: the planner's
// version starts false and flips in an effect, which is too late
// here — the autofocus decision below is made at mount, so the
// value has to be right on the first render.
function useIsNarrow() {
  const [narrow, setNarrow] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 767px)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const apply = () => setNarrow(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  return narrow;
}

interface KickMemberDialogProps {
  memberName: string;
  onCancel: () => void;
  onSubmit: (message: string) => Promise<void>;
}

/**
 * Kick a member out of the project (owner only). Same shell as the
 * shared ConfirmDialog — white card, backdrop click and Escape
 * cancel — with the one thing a kick needs on top: a required
 * message. The backend refuses an empty message with 400 and
 * delivers this text as a DM to the kicked member, so the dialog
 * blocks submit until the field holds real text. While the kick
 * is in flight the buttons lock; on failure the dialog stays open
 * with the message intact and the parent toasts the reason.
 *
 * Header is a centered column (icon on top, title below) and the
 * body text is centered too; the label, textarea, and buttons stay
 * left-aligned / right-aligned as before.
 */
export function KickMemberDialog({
  memberName,
  onCancel,
  onSubmit,
}: KickMemberDialogProps) {
  const { t } = useLanguage();
  const isNarrow = useIsNarrow();
  const [message, setMessage] = useState("");
  const [showRequiredError, setShowRequiredError] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !sending) onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel, sending]);

  const handleSubmit = async () => {
    if (!isKickMessageValid(message)) {
      setShowRequiredError(true);
      return;
    }
    setSending(true);
    try {
      await onSubmit(message.trim());
    } catch {
      // The parent toasts the failure; the dialog stays open with
      // the message intact so the owner can retry.
      setSending(false);
    }
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={t("mycollab.kickTitle", { name: memberName })}
      onClick={() => {
        if (!sending) onCancel();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-lg bg-surface p-6 shadow-xl max-md:max-w-[calc(100vw-2rem)] max-md:p-4"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <Icon
            name="error-circle"
            size={32}
            className="shrink-0 text-badge"
          />
          <h3 className="text-center text-lg font-bold text-ink">
            {t("mycollab.kickTitle", { name: memberName })}
          </h3>
        </div>
        <p className="text-center text-sm text-muted">
          {t("mycollab.kickBody", { name: memberName })}
        </p>
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="kick-message"
            className="text-sm font-medium text-ink"
          >
            {t("mycollab.kickMessageLabel", { name: memberName })}
          </label>
          <textarea
            id="kick-message"
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              if (showRequiredError && isKickMessageValid(e.target.value)) {
                setShowRequiredError(false);
              }
            }}
            placeholder={t("mycollab.kickMessagePlaceholder")}
            rows={3}
            autoFocus={!isNarrow}
            className="w-full resize-none rounded-lg bg-bg px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-accent max-md:text-base"
          />
          {showRequiredError && (
            <p role="alert" className="text-sm text-error">
              {t("mycollab.kickMessageRequired")}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 max-md:flex-col">
          <button
            type="button"
            disabled={sending}
            onClick={onCancel}
            className="cursor-pointer rounded-md bg-bg px-4 py-2 text-sm font-medium text-muted transition-colors hover:bg-line/50 disabled:opacity-50 max-md:min-h-11 max-md:w-full"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => void handleSubmit()}
            className="cursor-pointer rounded-md bg-badge px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-11 max-md:w-full"
          >
            {sending ? t("common.sending") : t("mycollab.kickSubmit")}
          </button>
        </div>
      </div>
    </div>
  );
}
