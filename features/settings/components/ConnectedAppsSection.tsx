"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { parseServerTime } from "@/lib/i18n/format";
import { ConfirmDialog } from "@/features/inbox/components/ConfirmDialog";
import { scopeCopy } from "@/features/oauth/api";
import {
  listMcpConnections,
  additionalMcpScopes,
  revokeMcpConnection,
  type McpConnectionRecord,
} from "../api";

function formatDate(value: string | null): string | null {
  if (!value) return null;
  const date = parseServerTime(value);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("en-GB");
}

/**
 * AI apps connected through OAuth consent, whatever MCP client
 * they are. Disconnecting one revokes only that app's access
 * right away; it has to ask again, on the consent screen, to
 * reconnect.
 */
export function ConnectedAppsSection() {
  const [connections, setConnections] = useState<McpConnectionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [pendingRevoke, setPendingRevoke] =
    useState<McpConnectionRecord | null>(null);

  const load = useCallback(() => {
    listMcpConnections()
      .then((rows) => {
        setConnections(rows);
        setLoadFailed(false);
      })
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const revoke = async () => {
    const connection = pendingRevoke;
    if (!connection || revokingId) return;
    setRevokingId(connection.id);
    try {
      await revokeMcpConnection(connection.id);
      setConnections((current) =>
        current.filter((candidate) => candidate.id !== connection.id),
      );
      setPendingRevoke(null);
      toast.success(`${connection.clientName} disconnected.`);
    } catch {
      toast.error(
        `Could not disconnect ${connection.clientName}. Try again.`,
      );
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold text-ink">Connected apps</h3>
        <p className="text-sm text-muted">
          AI apps you approved on the consent screen, such as Claude,
          Gemini, or ChatGPT. The chips on each app show what it can
          read and write. Write actions need a preview you confirm in
          the app first. Disconnect one and only that app loses
          access, right away.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-muted">Loading connected apps...</p>
      ) : loadFailed ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted">
            Could not load connected apps.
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
      ) : connections.length === 0 ? (
        <p className="text-sm text-muted">
          No apps connected yet. When you approve an app, it will show up
          here.
        </p>
      ) : (
        <div className="flex flex-col">
          {connections.map((connection, i) => {
            const created = formatDate(connection.createdAt);
            const lastUsed = formatDate(connection.lastUsedAt);
            return (
              <div
                key={connection.id}
                className={
                  "flex flex-wrap items-center justify-between gap-3 py-3 " +
                  (i > 0 ? "border-t border-line" : "")
                }
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="truncate text-sm font-medium text-ink">
                    {connection.clientName}
                    {connection.redirectHost ? (
                      <span className="font-normal text-muted">
                        {" "}
                        · {connection.redirectHost}
                      </span>
                    ) : null}
                  </span>
                  {connection.scopes.length > 0 ? (
                    <span className="flex flex-wrap gap-1.5">
                      {connection.scopes.map((scope) => (
                        <span
                          key={scope}
                          title={scope}
                          className="rounded-sm bg-bg px-2 py-0.5 text-xs text-muted"
                        >
                          {scopeCopy(scope).title}
                        </span>
                      ))}
                    </span>
                  ) : null}
                  {connection.scopes.length > 0 &&
                  additionalMcpScopes(connection.scopes).length > 0 ? (
                    <span className="text-xs text-muted">
                      More access is available. Reconnect and turn on
                      extra permissions only if you want them.
                    </span>
                  ) : null}
                  <span className="text-xs text-muted">
                    {connection.status}
                    {created ? ` · connected ${created}` : ""}
                    {lastUsed
                      ? ` · last used ${lastUsed}`
                      : " · never used"}
                  </span>
                </div>
                {connection.status === "active" ? (
                  <button
                    type="button"
                    disabled={revokingId === connection.id}
                    onClick={() => setPendingRevoke(connection)}
                    className="pressable cursor-pointer rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink disabled:cursor-wait disabled:opacity-60"
                  >
                    {revokingId === connection.id
                      ? "Disconnecting..."
                      : "Disconnect"}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {pendingRevoke ? (
        <ConfirmDialog
          title={`Disconnect ${pendingRevoke.clientName}?`}
          description={`${pendingRevoke.clientName} will lose access to your profile, collaborations, tasks, and applicants right away. To reconnect, it has to ask for your approval again.`}
          confirmLabel="Disconnect"
          busy={revokingId === pendingRevoke.id}
          busyLabel="Disconnecting..."
          onConfirm={() => void revoke()}
          onCancel={() => setPendingRevoke(null)}
        />
      ) : null}
    </div>
  );
}
