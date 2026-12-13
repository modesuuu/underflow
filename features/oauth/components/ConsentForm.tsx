"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@astryxdesign/core/Button";
import { ApiError } from "@/lib/api-client";
import { parseServerTime } from "@/lib/i18n/format";
import { AuthShell } from "@/features/auth/components/AuthShell";
import { getSession, restoreSession } from "@/features/auth/session";
import { useSessionUser } from "@/features/auth/store";
import {
  decideAuthorizeRequest,
  defaultSelectedScopes,
  getAuthorizeRequest,
  groupRequestedScopes,
  isReadOnlyRequest,
  isSafeRedirectUrl,
  isKnownScope,
  isSensitiveScope,
  scopeCopy,
  type AuthorizeRequest,
} from "../api";

type Phase = "loading" | "ready" | "expired" | "error" | "missing";

/**
 * OAuth consent screen. An MCP client sends the
 * user here with ?request_id=...; the backend holds the actual
 * authorization request, so this page shows what it asks for and
 * posts the decision back. The user picks the scopes: read starts
 * checked, write, applicants, and stay-connected start off.
 * Approving sends the checked scopes explicitly and needs at
 * least one. Approving or denying returns a redirect_url from
 * the backend and the browser follows it.
 * Nothing here builds a callback URL from query params.
 *
 * Signed out, the user goes to the normal login first. The full
 * consent path, request_id included, rides along in ?next= so
 * login lands back here. RequireAuth cannot do this job: it
 * preserves the pathname only and would drop the request_id.
 */
export function ConsentForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestId = searchParams.get("request_id")?.trim() ?? "";
  const sessionUser = useSessionUser();

  const [phase, setPhase] = useState<Phase>(requestId ? "loading" : "missing");
  const [request, setRequest] = useState<AuthorizeRequest | null>(null);
  const [selectedScopes, setSelectedScopes] = useState<string[]>([]);
  const [deciding, setDeciding] = useState<"approve" | "deny" | null>(null);
  const [decideError, setDecideError] = useState<string | null>(null);
  const loadSeq = useRef(0);

  const goToLogin = useCallback(() => {
    const next = `/oauth/consent?request_id=${encodeURIComponent(requestId)}`;
    router.replace(`/login?next=${encodeURIComponent(next)}`);
  }, [requestId, router]);

  const load = useCallback(() => {
    if (!requestId) return;
    restoreSession();
    if (!getSession()) {
      goToLogin();
      return;
    }
    const seq = ++loadSeq.current;
    getAuthorizeRequest(requestId)
      .then((loaded) => {
        if (seq !== loadSeq.current) return;
        setRequest(loaded);
        setSelectedScopes(defaultSelectedScopes(loaded.scopes));
        const expiryMs = loaded.expiresAt
          ? parseServerTime(loaded.expiresAt).getTime()
          : NaN;
        setPhase(
          Number.isFinite(expiryMs) && expiryMs <= Date.now()
            ? "expired"
            : "ready",
        );
      })
      .catch((err: unknown) => {
        if (seq !== loadSeq.current) return;
        if (err instanceof ApiError && err.status === 401) {
          goToLogin();
          return;
        }
        const gone =
          err instanceof ApiError &&
          (err.status === 404 ||
            err.status === 410 ||
            /expired|not_found|already_used/.test(err.code ?? ""));
        setPhase(gone ? "expired" : "error");
      });
  }, [requestId, goToLogin]);

  useEffect(() => {
    load();
  }, [load]);

  // A request can expire while the user reads the screen. Flip to
  // the expired state at that moment instead of letting Approve
  // fail against a dead request.
  useEffect(() => {
    if (phase !== "ready" || !request?.expiresAt) return;
    const ms = parseServerTime(request.expiresAt).getTime() - Date.now();
    if (!Number.isFinite(ms)) return;
    const timer = window.setTimeout(
      () => setPhase("expired"),
      Math.max(ms, 0),
    );
    return () => window.clearTimeout(timer);
  }, [phase, request]);

  const toggleScope = (scope: string, checked: boolean) => {
    setSelectedScopes((current) =>
      checked
        ? [...new Set([...current, scope])]
        : current.filter((candidate) => candidate !== scope),
    );
  };

  const decide = async (decision: "approve" | "deny") => {
    if (deciding || phase !== "ready") return;
    if (decision === "approve" && selectedScopes.length === 0) return;
    setDeciding(decision);
    setDecideError(null);
    try {
      const redirectUrl = await decideAuthorizeRequest(
        requestId,
        decision,
        selectedScopes,
      );
      // The backend built this URL and the API layer checked it.
      // Stay in the busy state: the browser is leaving.
      window.location.assign(redirectUrl);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        goToLogin();
        return;
      }
      if (
        err instanceof ApiError &&
        (err.status === 404 || err.status === 410)
      ) {
        setPhase("expired");
        setDeciding(null);
        return;
      }
      const message =
        err instanceof Error && !(err instanceof ApiError)
          ? err.message
          : "That did not go through. Check your connection and try again.";
      setDecideError(message);
      toast.error(message);
      setDeciding(null);
    }
  };

  const clientName = request?.clientName ?? "An app";
  const accountName =
    request?.user?.name ?? sessionUser?.name ?? "Your account";
  const accountUsername = request?.user?.username ?? sessionUser?.username;
  const accountEmail = request?.user?.email ?? sessionUser?.email;

  const footer = (
    <>
      You can disconnect connected apps any time in{" "}
      <Link
        href="/settings"
        className="font-medium text-ink underline underline-offset-2"
      >
        Settings
      </Link>
      .
    </>
  );

  if (phase === "loading") {
    return (
      <AuthShell
        title="Connect an app"
        subtitle="Loading the request..."
        footer={footer}
      >
        <div className="flex flex-col gap-3" aria-busy="true">
          <div className="h-14 animate-pulse rounded-lg bg-bg" />
          <div className="h-24 animate-pulse rounded-lg bg-bg" />
          <div className="h-11 animate-pulse rounded-md bg-bg" />
        </div>
      </AuthShell>
    );
  }

  if (phase !== "ready" || !request) {
    const copy =
      phase === "missing"
        ? {
            title: "This link is incomplete",
            subtitle:
              "It is missing the request the app sent you here with. Start the connection again from the app.",
          }
        : phase === "expired"
          ? {
              title: "This request has expired",
              subtitle:
                "Connection requests only live for a few minutes, and each one can be used once. Start again from the app and you will get a fresh one.",
            }
          : {
              title: "Could not load this request",
              subtitle:
                "The server did not answer. Nothing was approved or shared.",
            };
    return (
      <AuthShell title={copy.title} subtitle={copy.subtitle} footer={footer}>
        {phase === "error" ? (
          <Button
            label="Try again"
            variant="primary"
            size="lg"
            width="100%"
            onClick={() => {
              setPhase("loading");
              load();
            }}
          />
        ) : null}
      </AuthShell>
    );
  }

  const scopeGroups = groupRequestedScopes(request.scopes);
  const selectedReadOnly =
    selectedScopes.length > 0 && isReadOnlyRequest(selectedScopes);
  const expiryDate = request.expiresAt
    ? parseServerTime(request.expiresAt)
    : null;
  const expiryLabel =
    expiryDate && !Number.isNaN(expiryDate.getTime())
      ? expiryDate.toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : null;

  return (
    <AuthShell
      title={`${clientName} wants to connect`}
      subtitle="Choose what it can access, then approve or deny. Read access is checked for you. Write, applicants, and staying connected stay off unless you turn them on."
      footer={footer}
    >
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3 rounded-lg border border-line bg-bg px-4 py-3">
          {sessionUser?.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={sessionUser.photo}
              alt=""
              className="size-10 shrink-0 rounded-full object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-on-accent"
            >
              {accountName.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium text-ink">
              {accountName}
              {accountUsername ? (
                <span className="font-normal text-muted">
                  {" "}
                  @{accountUsername}
                </span>
              ) : null}
            </span>
            {accountEmail ? (
              <span className="truncate text-xs text-muted">
                {accountEmail}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <p className="text-sm font-medium text-ink">
            {clientName} is asking for this access. Only the checked
            items are approved:
          </p>
          {request.scopes.length === 0 ? (
            <p className="py-2 text-sm text-muted">
              No access was listed in this request, so there is nothing
              to approve. Deny it and start again from the app.
            </p>
          ) : (
            scopeGroups.map((group) => (
              <section
                key={group.id}
                aria-label={group.title}
                className="flex flex-col"
              >
                <p className="pb-0.5 text-sm font-semibold text-ink">
                  {group.title}
                </p>
                <p className="pb-1 text-sm text-muted">
                  {group.note}
                </p>
                {group.scopes.map((scope) => {
                  const copy = scopeCopy(scope);
                  const sensitive = isSensitiveScope(scope);
                  return (
                    <label
                      key={scope}
                      className="flex cursor-pointer gap-3 border-t border-line py-3 first:border-t-0"
                    >
                      <input
                        type="checkbox"
                        checked={selectedScopes.includes(scope)}
                        disabled={deciding !== null || !isKnownScope(scope)}
                        onChange={(event) =>
                          toggleScope(scope, event.target.checked)
                        }
                        className="mt-0.5 size-4 shrink-0"
                        style={{ accentColor: "var(--color-accent)" }}
                      />
                      <span className="flex flex-col gap-0.5">
                        <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                          {copy.title}
                          {sensitive ? (
                            <span className="rounded-sm bg-bg px-1.5 py-0.5 text-xs font-medium text-muted">
                              Sensitive
                            </span>
                          ) : null}
                        </span>
                        <span className="text-sm text-muted">
                          {copy.detail}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </section>
            ))
          )}
          {request.scopes.length > 0 && selectedScopes.length === 0 ? (
            <p role="alert" className="text-sm text-muted">
              Select at least one permission to approve, or deny the
              request.
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5 text-sm text-muted">
          {selectedScopes.length === 0 ? null : selectedReadOnly ? (
            <p>
              With this selection, {clientName} cannot post, edit, or
              delete anything in your account.
              {selectedScopes.includes("applicants:read")
                ? " It still cannot accept applicants for you."
                : ""}
            </p>
          ) : (
            <p>
              Some of the checked access can change things. {clientName}{" "}
              should show you a preview and ask you to confirm in the app
              before it creates or updates anything.
              {selectedScopes.includes("applicants:read")
                ? " It still cannot accept applicants for you."
                : ""}
            </p>
          )}
          {request.redirectHost ? (
            <p>
              After you decide, you will be sent back to{" "}
              <span className="font-medium text-ink">
                {request.redirectHost}
              </span>
              .
            </p>
          ) : null}
          {request.clientUri && isSafeRedirectUrl(request.clientUri) ? (
            <p>
              App website:{" "}
              <a
                href={request.clientUri}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-ink underline underline-offset-2"
              >
                {request.clientUri}
              </a>
            </p>
          ) : null}
          {expiryLabel ? (
            <p>This request expires at {expiryLabel}.</p>
          ) : null}
        </div>

        {decideError ? (
          <p
            role="alert"
            className="rounded-lg border border-line bg-bg px-4 py-3 text-sm text-ink"
          >
            {decideError}
          </p>
        ) : null}

        <div className="flex gap-3">
          <div className="flex-1">
            <Button
              label={deciding === "deny" ? "Denying..." : "Deny"}
              variant="secondary"
              size="lg"
              width="100%"
              isLoading={deciding === "deny"}
              isDisabled={deciding !== null}
              onClick={() => void decide("deny")}
            />
          </div>
          <div className="flex-1">
            <Button
              label={deciding === "approve" ? "Approving..." : "Approve"}
              variant="primary"
              size="lg"
              width="100%"
              isLoading={deciding === "approve"}
              isDisabled={deciding !== null || selectedScopes.length === 0}
              onClick={() => void decide("approve")}
            />
          </div>
        </div>
      </div>
    </AuthShell>
  );
}
