"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@/components/ui/Icon";
import { ApiError } from "@/lib/api-client";
import { parseServerTime } from "@/lib/i18n/format";
import { AuthShell } from "@/features/auth/components/AuthShell";
import { getSession, restoreSession } from "@/features/auth/session";
import { useSessionUser } from "@/features/auth/store";
import {
  decideAuthorizeRequest,
  getAuthorizeRequest,
  isReadOnlyRequest,
  isSafeRedirectUrl,
  scopeCopy,
  type AuthorizeRequest,
} from "../api";

type Phase = "loading" | "ready" | "expired" | "error" | "missing";

/**
 * OAuth consent screen. An MCP client (Claude, say) sends the
 * user here with ?request_id=...; the backend holds the actual
 * authorization request, so this page only shows what it asks
 * for and posts the decision back. Approving or denying returns
 * a redirect_url from the backend and the browser follows it.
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

  const decide = async (decision: "approve" | "deny") => {
    if (deciding || phase !== "ready") return;
    setDeciding(decision);
    setDecideError(null);
    try {
      const redirectUrl = await decideAuthorizeRequest(requestId, decision);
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

  const readOnly = isReadOnlyRequest(request.scopes);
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
      subtitle="Check what it can access, then approve or deny. There is nothing to pick: it is all of this, or none of it."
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

        <div className="flex flex-col">
          <p className="pb-1 text-sm font-medium text-ink">
            {clientName} will be able to:
          </p>
          {request.scopes.length === 0 ? (
            <p className="py-2 text-sm text-muted">
              No access was listed in this request.
            </p>
          ) : (
            request.scopes.map((scope) => {
              const copy = scopeCopy(scope);
              return (
                <div
                  key={scope}
                  className="flex gap-3 border-t border-line py-3 first:border-t-0"
                >
                  <Icon
                    name="check-circle"
                    size={20}
                    className="mt-0.5 shrink-0 text-accent"
                  />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium text-ink">
                      {copy.title}
                    </span>
                    <span className="text-sm text-muted">{copy.detail}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex flex-col gap-1.5 text-sm text-muted">
          {readOnly ? (
            <p>
              This is read-only. {clientName} cannot post, edit, or delete
              anything in your account.
            </p>
          ) : (
            <p>
              Some of this access can change things. {clientName} should
              show you a preview and ask you to confirm in the app before
              it creates or updates anything.
              {request.scopes.includes("applicants:read")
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
              isDisabled={deciding !== null}
              onClick={() => void decide("approve")}
            />
          </div>
        </div>
      </div>
    </AuthShell>
  );
}
