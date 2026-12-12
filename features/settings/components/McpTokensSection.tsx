"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { parseServerTime } from "@/lib/i18n/format";
import { ConfirmDialog } from "@/features/inbox/components/ConfirmDialog";
import { scopeCopy } from "@/features/oauth/api";
import {
  createMcpToken,
  listMcpTokens,
  revokeMcpToken,
  type McpTokenRecord,
} from "../api";

/**
 * MCP access tokens. A token lets an MCP client read the user's
 * profile, collaborations, tasks, and applicants, and write after
 * a preview the user confirms in the client. Scope chips reuse
 * the consent screen's plain labels. The raw token is shown once
 * after creation and never stored here.
 */
export function McpTokensSection() {
  const [tokens, setTokens] = useState<McpTokenRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [days, setDays] = useState(30);
  const [creating, setCreating] = useState(false);
  const [rawToken, setRawToken] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [pendingRevoke, setPendingRevoke] =
    useState<McpTokenRecord | null>(null);

  const load = useCallback(async () => {
    try {
      setTokens(await listMcpTokens());
    } catch {
      toast.error("Could not load MCP tokens.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Give the token a name first.");
      return;
    }
    setCreating(true);
    try {
      const created = await createMcpToken(trimmed, days);
      setRawToken(created.raw_token);
      setName("");
      await load();
      toast.success("MCP token created.");
    } catch {
      toast.error("Could not create the MCP token.");
    } finally {
      setCreating(false);
    }
  };

  const copyToken = async () => {
    if (!rawToken) return;
    try {
      await navigator.clipboard.writeText(rawToken);
      toast.success("Token copied.");
    } catch {
      toast.error("Copy failed. Select the token and copy it manually.");
    }
  };

  const revoke = async () => {
    const token = pendingRevoke;
    if (!token || revokingId) return;
    setRevokingId(token.id);
    try {
      await revokeMcpToken(token.id);
      // Gone from the list right away; listMcpTokens also filters
      // revoked rows out on every refresh.
      setTokens((current) =>
        current.filter((candidate) => candidate.id !== token.id),
      );
      setPendingRevoke(null);
      toast.success(`Token "${token.name}" revoked.`);
    } catch {
      toast.error("Could not revoke the MCP token. Try again.");
    } finally {
      setRevokingId(null);
    }
  };

  const inputClass =
    "w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink outline-none placeholder:text-subtle focus:border-accent";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold text-ink">MCP access tokens</h3>
        <p className="text-sm text-muted">
          Connect an MCP client with a token. It can read your profile,
          collaborations, tasks, and applicants to collaborations you
          own. After you confirm a preview in the client, it can also
          create and update tasks, create collaborations and posts, and
          apply to collaborations. Email and internal account fields
          are never shared.
        </p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink">Token name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="Claude Desktop local"
            className={inputClass}
          />
        </label>
        <div className="rounded-lg border border-line bg-bg px-3 py-2.5">
          <p className="text-sm text-muted">
            New tokens automatically get all current read and write
            access. There are no scope checkboxes to pick. Write actions
            show a preview first and only run after you confirm in your
            MCP client, and a token cannot accept applicants for you.
            Apps that support sign-in connect through Connected apps
            above instead; tokens are for local clients. Existing
            tokens keep the access they were created with, so create a
            new token if yours predates write access. You can revoke a
            token at any time.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">Expires in</span>
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className={inputClass}
            >
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={creating}
            className="pressable cursor-pointer rounded-md bg-accent px-5 py-2.5 text-sm font-medium text-on-accent transition-opacity disabled:cursor-not-allowed disabled:opacity-60"
          >
            {creating ? "Creating..." : "Create token"}
          </button>
        </div>
      </form>

      {rawToken ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-bg p-4">
          <p className="text-sm font-medium text-ink">
            Copy this token now. It will not be shown again.
          </p>
          <code className="block overflow-x-auto rounded-md bg-surface px-3 py-2 text-xs break-all text-ink">
            {rawToken}
          </code>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={copyToken}
              className="pressable cursor-pointer rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent"
            >
              Copy token
            </button>
            <button
              type="button"
              onClick={() => setRawToken(null)}
              className="pressable cursor-pointer rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink"
            >
              Done
            </button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted">Loading tokens...</p>
      ) : tokens.length === 0 ? (
        <p className="text-sm text-muted">No MCP tokens yet.</p>
      ) : (
        <div className="flex flex-col">
          {tokens.map((token, i) => (
            <div
              key={token.id}
              className={
                "flex flex-wrap items-center justify-between gap-3 py-3 " +
                (i > 0 ? "border-t border-line" : "")
              }
            >
              <div className="flex min-w-0 flex-col gap-1">
                <span className="truncate text-sm font-medium text-ink">
                  {token.name}
                </span>
                <span className="flex flex-wrap gap-1.5">
                  {token.scopes.map((scope) => (
                    <span
                      key={scope}
                      title={scope}
                      className="rounded-sm bg-bg px-2 py-0.5 text-xs text-muted"
                    >
                      {scopeCopy(scope).title}
                    </span>
                  ))}
                </span>
                <span className="text-xs text-muted">
                  {token.token_prefix}... · {token.status} · expires{" "}
                  {parseServerTime(token.expires_at).toLocaleDateString("en-GB")}
                  {token.last_used_at
                    ? ` · last used ${parseServerTime(token.last_used_at).toLocaleDateString("en-GB")}`
                    : " · never used"}
                </span>
              </div>
              {token.status === "active" ? (
                <button
                  type="button"
                  disabled={revokingId === token.id}
                  onClick={() => setPendingRevoke(token)}
                  className="pressable cursor-pointer rounded-md border border-line bg-surface px-4 py-2 text-sm font-medium text-ink disabled:cursor-wait disabled:opacity-60"
                >
                  {revokingId === token.id ? "Revoking..." : "Revoke"}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}
      {pendingRevoke ? (
        <ConfirmDialog
          title="Revoke this token?"
          description={`"${pendingRevoke.name}" will stop working right away. MCP clients using it will lose access, and this cannot be undone.`}
          confirmLabel="Revoke token"
          busy={revokingId === pendingRevoke.id}
          busyLabel="Revoking..."
          onConfirm={() => void revoke()}
          onCancel={() => setPendingRevoke(null)}
        />
      ) : null}
    </div>
  );
}
