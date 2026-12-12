"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { parseServerTime } from "@/lib/i18n/format";
import { ConfirmDialog } from "@/features/inbox/components/ConfirmDialog";
import { scopeCopy } from "@/features/oauth/api";
import {
  findClaudeConnection,
  listMcpConnections,
  missingMcpScopes,
  resolveMcpServerUrl,
  revokeMcpConnection,
  type McpConnectionRecord,
} from "../api";

const STEPS = [
  "Open Claude.ai and go to Settings, then Connectors.",
  "Choose Add custom connector and paste the server URL above.",
  "Approve the Underflow consent screen when Claude redirects you here.",
  "Start a chat, enable the Underflow MCP connector, and ask Claude to read your profile, collaborations, or tasks, or to create a task. Write actions show a preview for you to confirm first.",
];

/**
 * Connect Claude.ai guide. The connector is added from Claude's
 * side, so this card gives the server URL to copy, the steps, and
 * the live connection status from the same connected-apps API the
 * list below uses. Disconnect reuses the existing revoke flow.
 */
export function ConnectClaudeSection() {
  const serverUrl = resolveMcpServerUrl();
  const [connection, setConnection] =
    useState<McpConnectionRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = useCallback(() => {
    listMcpConnections()
      .then((rows) => {
        setConnection(findClaudeConnection(rows));
        setLoadFailed(false);
      })
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(serverUrl);
      toast.success("MCP server URL copied.");
    } catch {
      toast.error("Copy failed. Select the URL and copy it manually.");
    }
  };

  const disconnect = async () => {
    if (!connection || disconnecting) return;
    setDisconnecting(true);
    try {
      await revokeMcpConnection(connection.id);
      setConnection(null);
      setConfirmOpen(false);
      toast.success("Claude disconnected.");
    } catch {
      toast.error("Could not disconnect Claude. Try again.");
    } finally {
      setDisconnecting(false);
    }
  };

  const needsReconnect =
    connection !== null &&
    connection.scopes.length > 0 &&
    missingMcpScopes(connection.scopes).length > 0;
  const lastUsed = connection?.lastUsedAt
    ? parseServerTime(connection.lastUsedAt).toLocaleDateString("en-GB")
    : null;

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-line bg-bg p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold text-ink">
            Connect Claude.ai
          </h3>
          <p className="text-sm text-muted">
            Let Claude read your profile, collaborations, tasks, and
            applicants to collaborations you own. It can also create
            and update tasks, create collaborations and posts, and
            apply to collaborations, after showing you a preview to
            confirm. You approve all of it on the consent screen.
          </p>
        </div>
        <span
          className={
            "rounded-sm px-2 py-0.5 text-xs font-medium " +
            (connection
              ? "bg-accent text-on-accent"
              : "bg-surface text-muted")
          }
        >
          {loading
            ? "Checking..."
            : needsReconnect
              ? "Reconnect needed"
              : connection
                ? "Connected"
                : "Not connected"}
        </span>
      </div>

      {loadFailed ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted">
            Could not check the Claude connection.
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              load();
            }}
            className="pressable cursor-pointer rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink"
          >
            Try again
          </button>
        </div>
      ) : connection ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted">
            {connection.clientName} is connected
            {lastUsed ? ` · last used ${lastUsed}` : " · never used"}.
          </p>
          {connection.scopes.length > 0 ? (
            <span className="flex flex-wrap gap-1.5">
              {connection.scopes.map((scope) => (
                <span
                  key={scope}
                  title={scope}
                  className="rounded-sm bg-surface px-2 py-0.5 text-xs text-muted"
                >
                  {scopeCopy(scope).title}
                </span>
              ))}
            </span>
          ) : null}
          {needsReconnect ? (
            <p className="rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-muted">
              This connection was approved before write access existed,
              so Claude can still only read. To add it, disconnect
              Claude below, then add the custom connector again in
              Claude.ai and approve the new consent screen.
            </p>
          ) : (
            <p className="text-sm text-muted">
              Includes the current read and write access. Claude shows
              a preview and asks you to confirm before it changes
              anything, and it cannot accept applicants for you.
            </p>
          )}
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink">
          MCP server URL
        </span>
        <code className="block overflow-x-auto rounded-md bg-surface px-3 py-2 text-xs break-all text-ink">
          {serverUrl}
        </code>
      </div>

      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-muted">
        {STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={copyUrl}
          className="pressable cursor-pointer rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent"
        >
          Copy server URL
        </button>
        <a
          href="https://claude.ai"
          target="_blank"
          rel="noreferrer"
          className="pressable cursor-pointer rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink"
        >
          Open Claude.ai
        </a>
        {connection ? (
          <button
            type="button"
            disabled={disconnecting}
            onClick={() => setConfirmOpen(true)}
            className="pressable cursor-pointer rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink disabled:cursor-wait disabled:opacity-60"
          >
            {disconnecting ? "Disconnecting..." : "Disconnect Claude"}
          </button>
        ) : null}
      </div>

      {confirmOpen && connection ? (
        <ConfirmDialog
          title="Disconnect Claude?"
          description="Claude will lose access to your profile, collaborations, tasks, and applicants right away. To reconnect, add the custom connector again and approve the consent screen."
          confirmLabel="Disconnect"
          busy={disconnecting}
          busyLabel="Disconnecting..."
          onConfirm={() => void disconnect()}
          onCancel={() => setConfirmOpen(false)}
        />
      ) : null}
    </div>
  );
}
