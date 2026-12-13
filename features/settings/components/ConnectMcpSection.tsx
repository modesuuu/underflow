"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { parseServerTime } from "@/lib/i18n/format";
import { scopeCopy } from "@/features/oauth/api";
import {
  activeMcpConnections,
  listMcpConnections,
  additionalMcpScopes,
  resolveMcpServerUrl,
  type McpConnectionRecord,
} from "../api";

const STEPS = [
  "Open an AI app that supports MCP connectors, such as Claude, Gemini, or ChatGPT.",
  "Add a custom MCP connector or server and paste the server URL above.",
  "Approve the Underflow consent screen when the app redirects you here, and choose which permissions to turn on.",
  "Start a chat, enable the Underflow MCP connector, and ask the AI to read your profile, collaborations, or tasks, or to create a task. Write actions show a preview for you to confirm first.",
];

/**
 * Connect AI via MCP guide. The connector is added from the AI
 * app's side, so this card gives the server URL to copy, the
 * steps, and the live status of every connected MCP client.
 * Disconnecting a specific client happens in Connected apps
 * below, one client at a time.
 */
export function ConnectMcpSection() {
  const serverUrl = resolveMcpServerUrl();
  const [connections, setConnections] = useState<McpConnectionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(() => {
    listMcpConnections()
      .then((rows) => {
        setConnections(activeMcpConnections(rows));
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

  const hasAdditionalAccess = connections.some(
    (connection) =>
      connection.scopes.length > 0 &&
      additionalMcpScopes(connection.scopes).length > 0,
  );

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-line bg-bg p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold text-ink">
            Connect AI via MCP
          </h3>
          <p className="text-sm text-muted">
            Connect Claude, Gemini, ChatGPT, or another MCP client.
            You choose what each app can access on the consent
            screen: read access is checked for you, and write access
            and reading applicants stay off unless you turn them on.
            Write actions still show you a preview to confirm first.
          </p>
        </div>
        <span
          className={
            "rounded-sm px-2 py-0.5 text-xs font-medium " +
            (connections.length > 0
              ? "bg-accent text-on-accent"
              : "bg-surface text-muted")
          }
        >
          {loading
            ? "Checking..."
            : connections.length > 0
              ? `Connected (${connections.length})`
              : "Not connected"}
        </span>
      </div>

      {loadFailed ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted">
            Could not check your MCP connections.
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
      ) : connections.length > 0 ? (
        <div className="flex flex-col gap-2">
          {connections.map((connection) => {
            const lastUsed = connection.lastUsedAt
              ? parseServerTime(connection.lastUsedAt).toLocaleDateString(
                  "en-GB",
                )
              : null;
            return (
              <div key={connection.id} className="flex flex-col gap-1.5">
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
              </div>
            );
          })}
          {hasAdditionalAccess ? (
            <p className="text-sm text-muted">
              More access is available if you want it. A read-only
              connection is fine as it is. To add write or applicants
              access, disconnect that app in Connected apps below,
              then add the MCP connector again in the app and turn
              those permissions on.
            </p>
          ) : (
            <p className="text-sm text-muted">
              Includes the current read and write access. The AI shows
              a preview and asks you to confirm before it changes
              anything, and it cannot accept applicants for you.
              Disconnect a specific app in Connected apps below.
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
      </div>
    </div>
  );
}
