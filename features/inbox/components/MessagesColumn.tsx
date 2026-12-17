"use client";

import { useState } from "react";
import clsx from "clsx";
import { Avatar } from "@/components/ui/Avatar";
import { Icon } from "@/components/ui/Icon";
import { toast } from "sonner";
import {
  clearThread,
  deleteThread,
  restoreThread,
  unreadCount,
} from "../store";
import type { Conversation } from "../types";
import { ConfirmDialog } from "./ConfirmDialog";
import { ThreadOptionsMenu } from "./ThreadOptionsMenu";
import { useLanguage } from "@/lib/i18n/LanguageProvider";

interface MessagesColumnProps {
  conversations: Conversation[];
  selectedId: string | null;
  query: string;
  onQueryChange: (value: string) => void;
  onSelect: (id: string) => void;
  className?: string;
}

type ConfirmState = { kind: "clear" | "delete"; thread: Conversation } | null;

/**
 * Left rail of the Inbox (Figma 386:5), WhatsApp-Web model: title
 * and search stay fixed, ONLY the list scrolls, hint pinned at the
 * bottom. Pinned threads sort first (the store keeps the rest in
 * latest-activity order). Every row carries the kebab menu with the
 * thread actions; the destructive ones (Clear, Delete) confirm
 * through a dialog owned here.
 */
export function MessagesColumn({
  conversations,
  selectedId,
  query,
  onQueryChange,
  onSelect,
  className,
}: MessagesColumnProps) {
  const { t } = useLanguage();
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [tab, setTab] = useState<"all" | "unread" | "applications" | "archived">("all");

  // Filter tabs (audit P1 #13): archived threads live only
  // under their own tab; the other tabs never show them.
  const visible = conversations.filter((thread) => {
    if (tab === "archived") return !!thread.archived;
    if (thread.archived) return false;
    if (tab === "unread") return unreadCount(thread) > 0;
    if (tab === "applications") return (thread.applications?.length ?? 0) > 0;
    return true;
  });
  const sorted = [...visible].sort(
    (a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false),
  );

  return (
    <section
      aria-label={t("inbox.conversations")}
      className={clsx(
        "flex h-full w-full shrink-0 flex-col border-r border-line bg-chrome lg:w-[336px]",
        className
      )}
    >
      <div className="flex shrink-0 flex-col gap-5 px-6 pt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-[28px] font-bold text-ink">{t("inbox.messages")}</h2>
        </div>

        <label className="relative block">
          <span className="sr-only">{t("inbox.searchConversations")}</span>
          <Icon
            name="search"
            size={18}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={t("common.search")}
            className="h-[42px] w-full rounded-lg border border-line bg-active pr-3 pl-9 text-sm text-ink outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
          />
        </label>

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t("inbox.conversations")}>
          {(
            [
              { id: "all", label: t("inbox.tabAll") },
              { id: "unread", label: t("inbox.tabUnread") },
              { id: "applications", label: t("inbox.tabApplications") },
              { id: "archived", label: t("inbox.tabArchived") },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`cursor-pointer rounded-full border px-3 py-1 text-[13px] font-medium transition-colors ${
                tab === item.id
                  ? "border-accent bg-accent text-on-accent"
                  : "border-line bg-surface text-muted hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <ul className="no-scrollbar flex flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-2">
        {sorted.map((thread, index) => {
          const last =
            thread.messages[thread.messages.length - 1] ?? thread.preview;
          const selected = thread.id === selectedId;
          const threadUnread = unreadCount(thread);
          const unread = threadUnread > 0;
          return (
            <li key={thread.id}>
              <div
                className={`flex items-center rounded-lg pr-1 transition-colors ${
                  selected ? "bg-active" : "hover:bg-active/70"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(thread.id)}
                  aria-current={selected || undefined}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-2 py-2 text-left"
                >
                  <Avatar size={42} alt={thread.name} src={thread.avatarUrl} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-base leading-snug font-medium text-ink">
                        {thread.name}
                      </span>
                      {thread.pinned && (
                        <Icon
                          name="pin"
                          size={14}
                          className="shrink-0 text-muted"
                        />
                      )}
                      {thread.muted && (
                        <Icon
                          name="bell-off"
                          size={14}
                          className="shrink-0 text-muted"
                        />
                      )}
                    </span>
                    <span
                      className={`truncate text-[13px] leading-snug ${
                        unread ? "font-medium text-ink" : "text-muted"
                      }`}
                    >
                      {last
                        ? `${last.from === "me" ? t("inbox.youPrefix") : ""}${last.text}`
                        : t("inbox.noMessagesYet")}
                    </span>
                  </span>
                  <span className="flex h-[42px] flex-col items-end justify-between py-0.5">
                    <span className="text-[11px] leading-none font-medium text-muted">
                      {last?.timeLabel ?? ""}
                    </span>
                    {unread ? (
                      <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[10px] leading-none font-semibold text-on-accent">
                        {threadUnread}
                      </span>
                    ) : (
                      <span className="h-[18px]" />
                    )}
                  </span>
                </button>
                {thread.kind !== "system" && (
                  <ThreadOptionsMenu
                    thread={thread}
                    onClearRequest={(t) => setConfirm({ kind: "clear", thread: t })}
                    onDeleteRequest={(t) =>
                      setConfirm({ kind: "delete", thread: t })
                    }
                  />
                )}
              </div>
            </li>
          );
        })}
        {visible.length === 0 && (
          <li className="px-2 text-sm text-muted">
            {query
              ? t("inbox.noConversationsMatch")
              : tab === "archived"
                ? t("inbox.noArchivedThreads")
                : tab === "unread"
                  ? t("inbox.noUnreadThreads")
                  : tab === "applications"
                    ? t("inbox.noApplicationThreads")
                    : t("inbox.noConversationsMatch")}
          </li>
        )}
      </ul>

      <p className="shrink-0 px-6 pt-2 pb-6 text-sm text-muted">
        {t("inbox.chatWithApplicants")}
      </p>

      {confirm && (
        <ConfirmDialog
          title={confirm.kind === "delete" ? t("inbox.deleteChat") : t("inbox.clearChat")}
          description={
            confirm.kind === "delete"
              ? t("inbox.deleteChatBody", { name: confirm.thread.name })
              : t("inbox.clearChatBody")
          }
          confirmLabel={confirm.kind === "delete" ? t("inbox.deleteChat") : t("inbox.clearChat")}
          onConfirm={() => {
            const snapshot = confirm.thread;
            if (confirm.kind === "delete") {
              deleteThread(snapshot.id);
              toast(t("inbox.chatDeleted"), {
                description: snapshot.name,
                duration: 5000,
                action: {
                  label: t("common.undo"),
                  onClick: () => restoreThread(snapshot),
                },
              });
            } else {
              clearThread(snapshot.id);
              toast(t("inbox.chatCleared"), {
                description: snapshot.name,
                duration: 5000,
                action: {
                  label: t("common.undo"),
                  onClick: () => restoreThread(snapshot),
                },
              });
            }
            setConfirm(null);
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </section>
  );
}
