"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { parseServerTime } from "@/lib/i18n/format";
import { ConfirmDialog } from "@/features/inbox/components/ConfirmDialog";
import {
  createMcpToken,
  listMcpTokens,
  revokeMcpToken,
  type McpScope,
  type McpTokenRecord,
} from "../api";

/** The permissions a token can be granted, in plain words. The
 *  scope string is what the backend stores and enforces. */
const SCOPE_OPTIONS: {
  scope: McpScope;
  label: string;
  description: string;
}[] = [
  {
    scope: "profile:read",
    label: "Read my profile",
    description: "Your name, username, photo, and bio. Never your email.",
  },
  {
    scope: "collab:read",
    label: "Search and read collaborations",
    description: "Find collaborations and read the ones you can access.",
  },
  {
    scope: "tasks:read",
    label: "Read my tasks",
    description: "See your planner tasks and when they are due.",
  },
];

function scopeLabel(scope: string): string {
  return SCOPE_OPTIONS.find((option) => option.scope === scope)?.label ?? scope;
}

/**
 * MCP access tokens. A token lets an MCP client read only what the
 * scopes picked below allow. The raw token is shown once after
 * creation and never stored here.
 */
export function McpTokensSection() {
  const [tokens, setTokens] = useState<McpTokenRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [days, setDays] = useState(30);
  // Least privilege by default: profile only, the rest opt-in.
  const [scopes, setScopes] = useState<McpScope[]>(["profile:read"]);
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
    if (scopes.length === 0) {
      toast.error("Pick at least one permission for the token.");
      return;
    }
    setCreating(true);
    try {
      const created = await createMcpToken(trimmed, days, scopes);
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

  const toggleScope = (scope: McpScope, checked: boolean) => {
    setScopes((current) =>
      checked
        ? SCOPE_OPTIONS.map((option) => option.scope).filter(
            (candidate) => candidate === scope || current.includes(candidate),
          )
        : current.filter((candidate) => candidate !== scope),
    );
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
          Connect an MCP client with a token that can only read what you
          allow below. Email and internal account fields are never shared.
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
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-ink">
            Permissions
          </legend>
          <p className="mb-2 text-sm text-muted">
            Pick only what this client needs. Everything here is read-only,
            and you can revoke the token at any time. Existing tokens keep
            the permissions they were created with, so create a new token
            to add collaboration or task access.
          </p>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setScopes(SCOPE_OPTIONS.map((option) => option.scope))
              }
              className="pressable cursor-pointer rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink"
            >
              Select all read-only
            </button>
            <span className="text-xs text-muted">
              Selected:{" "}
              {scopes.length === 0
                ? "none"
                : scopes.map((scope) => scopeLabel(scope)).join(", ")}
            </span>
          </div>
          <div className="flex flex-col gap-2">
            {SCOPE_OPTIONS.map((option) => {
              const checked = scopes.includes(option.scope);
              return (
                <label
                  key={option.scope}
                  className={
                    "flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 " +
                    (checked
                      ? "border-accent bg-bg"
                      : "border-line bg-surface")
                  }
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      toggleScope(option.scope, e.target.checked)
                    }
                    className="mt-0.5 h-4 w-4 shrink-0"
                    style={{ accentColor: "#35702b" }}
                  />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-sm font-medium text-ink">
                      {option.label}{" "}
                      <code className="text-xs font-normal text-muted">
                        {option.scope}
                      </code>
                    </span>
                    <span className="text-sm text-muted">
                      {option.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          {scopes.length === 0 ? (
            <p role="alert" className="mt-2 text-sm text-error">
              Pick at least one permission to create a token.
            </p>
          ) : null}
        </fieldset>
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
            disabled={creating || scopes.length === 0}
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
                      {scopeLabel(scope)}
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
