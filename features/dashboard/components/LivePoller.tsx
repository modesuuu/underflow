"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useIsAuthenticated } from "@/features/auth/store";
import { getSession, getSessionUser, setSession } from "@/features/auth/session";
import {
  apiFetch,
  refreshSessionToken,
  type ApiEnvelope,
} from "@/lib/api-client";
import { getFeedPage } from "../api";
import { shouldSkipAuthedRefetch } from "../live-poller-utils";
import { syncLikeCount } from "../like-store";
import { setCommentCount } from "../comment-count-store";
import {
  getNotifications,
  mapWireNotification,
  type BackendNotification,
} from "../notifications-api";
import {
  addNotification,
  removeNotification,
  setNotifications,
} from "../notifications-store";
import {
  applyRealtimeInboxMessage,
  applyRealtimeInboxUpdate,
  refreshConversations,
} from "@/features/inbox/store";
import {
  applyRealtimeZoneMessage,
  applyRealtimeZoneMessageDeleted,
  applyRealtimeZoneMessageUpdated,
} from "@/features/circle/store";
import { refreshCircles, updateCircle } from "@/features/circle/circles";
import { applyRealtimePlannerTask } from "@/features/planner/store";
import type { PlannerTask } from "@/features/planner/types";
import {
  applyThemeMode,
  type ThemeMode,
} from "@/components/ui/ThemeToggle";
import type { ZoneMessage } from "@/features/circle/types";
import type { BackendInboxMessage } from "@/features/inbox/api";

/**
 * LivePoller — realtime delivery for notifications + like/comment counts.
 *
 * PRIMARY: a WebSocket to the underflow-realtime server
 * (NEXT_PUBLIC_REALTIME_URL, default ws://127.0.0.1:8080). The client
 * authenticates with its JWT as the first message, then the server pushes:
 *  - "notification" -> the new notification is prepended to the store
 *  - "notification-removed" -> that notification disappears
 *  - "post-stats" -> the post's like/comment counts update in place
 *  - "comment-stats" -> a comment's like count updates in place
 * Reconnects with exponential backoff (1s, 2s, 4s, 8s, 16s, max 30s).
 *
 * FALLBACK: while the socket is not connected (failed / reconnecting),
 * the 5s polling loop runs (getNotifications + getFeedPage(1) on
 * feed-ish pages), so nothing is ever lost if the WS server is down.
 * When the socket reconnects, polling stops and one fresh fetch runs
 * to catch anything that arrived during the gap.
 *
 * Pauses everything while the tab is hidden; fetches + reconnects
 * immediately when it becomes visible again. Renders nothing; mounted
 * once in RootShell so it keeps running across navigations. All
 * fetches / socket errors are best-effort — nothing here can crash
 * the page.
 */

/** Poll cadence while the socket is down (5s). */
const POLL_MS = 5000;
/** Reconnect backoff steps (ms), capped at the last value. */
const BACKOFF_MS = [1000, 2000, 4000, 8000, 16000, 30000];
/** WS endpoint (override per environment via .env.local). */
const WS_URL = process.env.NEXT_PUBLIC_REALTIME_URL ?? "ws://127.0.0.1:8080";

export function LivePoller() {
  const isAuthed = useIsAuthenticated();
  const pathname = usePathname();
  // The socket must survive navigation, so the effect does not depend
  // on pathname — the current path is read through a ref instead.
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const isAuthedRef = useRef(isAuthed);
  isAuthedRef.current = isAuthed;

  // One-time profile backfill: the five old one-shot effects (photo,
  // display name, email-verified flag, role, theme) each fetched the
  // whole profile to patch one missing session field — 3 fetches per
  // login. Now a single GET /api/profiles/me per mount, and every
  // field is derived from that one response with its own skip
  // condition preserved. The theme PUT stays conditional (only when
  // the account has no theme): it must never fire unconditionally.
  // Best-effort — a failure never crashes the page; the fetch
  // retries (the theme effect's old retry loop) while the backend
  // is unreachable, and the guard resets on logout so the next
  // login retries.
  const profileBackfillDone = useRef(false);
  useEffect(() => {
    if (!isAuthed) {
      profileBackfillDone.current = false;
      return;
    }
    if (profileBackfillDone.current) return;
    // Mark done up front (the old photo/name/verify/role effects
    // did the same): under StrictMode the effect runs twice in dev,
    // and this keeps the second run from firing a duplicate fetch.
    // The retry loop below still covers a backend that is briefly
    // unreachable.
    profileBackfillDone.current = true;
    let cancelled = false;
    (async () => {
      for (let attempt = 0; attempt < 5 && !cancelled; attempt++) {
        if (attempt > 0) {
          await new Promise((r) => setTimeout(r, attempt * 2000));
        }
        try {
          const res = await apiFetch<
            ApiEnvelope<{
              photo_profile_url?: string | null;
              full_name?: string | null;
              email_verified?: boolean;
              role?: string | null;
              theme_mode?: string | null;
            }>
          >("/api/profiles/me");
          const data = res.data ?? {};
          const sess = getSession();
          if (!sess) return;
          const user = sess.user;
          const patch: Partial<typeof user> = {};
          // Photo: only when the session has none and the profile has one.
          if (!user.photo && data.photo_profile_url) {
            patch.photo = data.photo_profile_url;
          }
          // Display name: only while the session name still equals the
          // username (old sessions saved before display names).
          const fullName = data.full_name?.trim();
          if (fullName && user.name === user.username) {
            patch.name = fullName;
          }
          // Email-verified flag: only while still unknown.
          if (
            user.emailVerified === undefined &&
            typeof data.email_verified === "boolean"
          ) {
            patch.emailVerified = data.email_verified;
          }
          // Role: only when the session has none.
          if (!user.role && data.role) {
            patch.role = data.role as "user" | "monitor" | "super_admin";
          }
          if (Object.keys(patch).length > 0) {
            setSession({ ...sess, user: { ...user, ...patch } });
          }
          // Theme sync (2026-11-18): the account carries the theme
          // mode so it follows the user across origins, browsers,
          // and devices (localStorage alone is per-origin and looked
          // like the choice was never saved). Account value wins
          // when present; a local-only choice is pushed up once.
          const accountMode = data.theme_mode;
          const local = localStorage.getItem("uf-theme-mode");
          const isMode = (v: string | null | undefined): v is ThemeMode =>
            v === "light" || v === "dark" || v === "system";
          if (isMode(accountMode)) {
            if (local !== accountMode) {
              localStorage.setItem("uf-theme-mode", accountMode);
              applyThemeMode(accountMode);
            }
          } else if (isMode(local)) {
            await apiFetch("/api/profiles/me", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ theme_mode: local }),
            });
          }
          return;
        } catch {
          // Backend not answering yet: back off and retry.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthed]);

  // Token refresh (audit P0, 2026-11-14): when the session token
  // is in its last day, swap it for a fresh one. The rotation
  // itself lives in lib/api-client (refreshSessionToken) because
  // it must be single-flight: this poller used to rotate on its
  // own while other requests were still carrying the old token,
  // and a remount could rotate a second time — the revoked-token
  // 401 wave fixed 2026-11-16. One shot per mount, best-effort.
  const tokenRefreshDone = useRef(false);
  useEffect(() => {
    if (!isAuthed || tokenRefreshDone.current) return;
    tokenRefreshDone.current = true;
    void refreshSessionToken();
  }, [isAuthed]);

  useEffect(() => {
    if (!isAuthed) return;
    let stopped = false;
    let ws: WebSocket | null = null;
    let authed = false;
    let backoffIdx = 0;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let lastFetchAllAt = 0;

    const isFeedPage = () => {
      const p = pathnameRef.current;
      return p === "/" || p?.startsWith("/dashboard");
    };

    const fetchNotifications = async () => {
      try {
        const items = await getNotifications();
        if (!stopped) setNotifications(items);
      } catch {
        // Best-effort: the next tick retries.
      }
    };
    const fetchPostStats = async () => {
      if (!isFeedPage()) return; // only where the counts are visible
      try {
        // Paginated reuse (login-burst Fix 2B): the feed already
        // loaded these same 10 posts with the token — re-fetching
        // the whole unpaginated list every 5s duplicated the login
        // burst. The like-store is a no-op for posts outside the
        // visible page, so syncing only page 1 loses nothing.
        const { posts } = await getFeedPage(1);
        if (stopped) return;
        for (const post of posts) {
          syncLikeCount(post.id, post.likes);
          setCommentCount(post.id, post.commentCount);
        }
      } catch {
        // Best-effort: the next tick retries.
      }
    };
    const fetchAll = () => {
      // Stamp the run so the WS `authed` handler can skip its
      // refetch when the mount fetch just ran (login-burst Fix 2B).
      lastFetchAllAt = Date.now();
      void fetchNotifications();
      void fetchPostStats();
      void refreshConversations();
      // Circle nav badge: re-fetch the list so its unread totals
      // stay correct even if a realtime bump was missed (socket
      // was down, tab was hidden, or the push arrived before the
      // list loaded). Only runs while polling, i.e. while WS is down.
      void refreshCircles();
    };

    const wsLive = () =>
      authed && ws !== null && ws.readyState === WebSocket.OPEN;

    const startPolling = () => {
      if (pollTimer !== null || document.hidden) return;
      pollTimer = window.setInterval(() => {
        if (stopped || document.hidden) return;
        if (wsLive()) return; // WS is live: polling stays quiet
        fetchAll();
      }, POLL_MS);
    };
    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const scheduleReconnect = () => {
      if (stopped || document.hidden) return;
      const delay = BACKOFF_MS[Math.min(backoffIdx, BACKOFF_MS.length - 1)];
      backoffIdx += 1;
      reconnectTimer = window.setTimeout(() => {
        if (!stopped) connect();
      }, delay);
    };

    const connect = () => {
      if (stopped || !isAuthedRef.current || document.hidden) return;
      const token = getSession()?.token;
      if (!token) {
        // No session token yet (e.g. still restoring) — retry with backoff.
        scheduleReconnect();
        return;
      }
      let socket: WebSocket;
      try {
        socket = new WebSocket(WS_URL);
      } catch {
        scheduleReconnect();
        return;
      }
      ws = socket;

      socket.onopen = () => {
        // Authenticate first; the server only routes after auth.
        try {
          socket.send(JSON.stringify({ type: "auth", token }));
        } catch {
          // send failed: close will follow and trigger reconnect.
        }
      };

      socket.onmessage = (event) => {
        let msg: { type?: string; payload?: Record<string, unknown> };
        try {
          msg = JSON.parse(typeof event.data === "string" ? event.data : "");
        } catch {
          return; // ignore non-JSON
        }
        if (!msg || typeof msg.type !== "string") return;

        if (msg.type === "authed") {
          // WS is live: stop polling, one fresh fetch to catch the
          // gap — unless fetchAll just ran (login-burst Fix 2B: the
          // mount fetch and this refetch raced within milliseconds
          // at login, downloading everything twice).
          authed = true;
          backoffIdx = 0;
          stopPolling();
          if (!shouldSkipAuthedRefetch(lastFetchAllAt, Date.now()))
            fetchAll();
          return;
        }
        if (msg.type === "notification") {
          const raw = (msg.payload as { notification?: unknown } | undefined)
            ?.notification;
          if (raw) {
            try {
              addNotification(mapWireNotification(raw as BackendNotification));
            } catch {
              // A malformed push never breaks the page; the next poll fixes it.
            }
          }
          return;
        }
        if (msg.type === "notification-removed") {
          const id = (msg.payload as { notificationId?: unknown } | undefined)
            ?.notificationId;
          if (typeof id === "string") removeNotification(id);
          return;
        }
        if (msg.type === "post-stats") {
          const p = (msg.payload ?? {}) as {
            postId?: unknown;
            likes?: unknown;
            commentCount?: unknown;
          };
          if (typeof p.postId === "string") {
            if (typeof p.likes === "number")
              syncLikeCount(p.postId, p.likes);
            if (typeof p.commentCount === "number")
              setCommentCount(p.postId, p.commentCount);
          }
          return;
        }
        if (msg.type === "inbox-message") {
          const conversationId = msg.payload?.conversationId;
          const message = msg.payload?.message;
          if (typeof conversationId === "string" && message) {
            applyRealtimeInboxMessage(
              conversationId,
              message as unknown as BackendInboxMessage,
            );
          }
          return;
        }
        if (msg.type === "inbox-update") {
          const conversationId = msg.payload?.conversationId;
          if (typeof conversationId === "string") {
            applyRealtimeInboxUpdate(conversationId);
          }
          return;
        }
        if (msg.type === "zone-message") {
          const circleId = msg.payload?.circleId;
          const zoneId = msg.payload?.zoneId;
          const message = msg.payload?.message;
          if (
            typeof circleId === "string" &&
            typeof zoneId === "string" &&
            message
          ) {
            applyRealtimeZoneMessage({
              circleId,
              zoneId,
              message: message as unknown as ZoneMessage,
            });
            // Live Circle sidebar badge: bump the list's unreadCount
            // so the nav badge updates on every page, not only while
            // the Circle page is open. CircleWorkspace owns the bump
            // while on /circle (it also skips the zone being viewed),
            // so this branch stays out of its way there. Own
            // messages never count as unread.
            const authorId = (message as { authorId?: unknown }).authorId;
            const myId = getSessionUser()?.id;
            const onCirclePage = (pathnameRef.current ?? "").startsWith(
              "/circle",
            );
            if (
              typeof authorId === "string" &&
              authorId !== myId &&
              !onCirclePage
            ) {
              updateCircle(circleId, (c) => ({
                ...c,
                unreadCount: c.unreadCount + 1,
              }));
            }
          }
          return;
        }
        if (msg.type === "zone-message-updated") {
          const circleId = msg.payload?.circleId;
          const zoneId = msg.payload?.zoneId;
          const message = msg.payload?.message;
          if (
            typeof circleId === "string" &&
            typeof zoneId === "string" &&
            message
          ) {
            applyRealtimeZoneMessageUpdated({
              circleId,
              zoneId,
              message: message as unknown as ZoneMessage,
            });
          }
          return;
        }
        if (msg.type === "zone-message-deleted") {
          const circleId = msg.payload?.circleId;
          const zoneId = msg.payload?.zoneId;
          const messageId = msg.payload?.messageId;
          if (
            typeof circleId === "string" &&
            typeof zoneId === "string" &&
            typeof messageId === "string"
          ) {
            applyRealtimeZoneMessageDeleted({ circleId, zoneId, messageId });
          }
          return;
        }
        if (msg.type === "planner-task") {
          const collabId = msg.payload?.collabId;
          const task = msg.payload?.task;
          if (typeof collabId === "string" && task) {
            applyRealtimePlannerTask({
              collabId,
              task: task as unknown as PlannerTask,
            });
          }
          return;
        }
        if (msg.type === "comment-stats") {
          const p = (msg.payload ?? {}) as {
            commentId?: unknown;
            likes?: unknown;
          };
          // Comment likes share the like-store under the
          // "comment:<id>" key (see LikeButton); syncLikeCount only
          // overwrites the count and preserves the local `liked`.
          if (typeof p.commentId === "string" && typeof p.likes === "number")
            syncLikeCount("comment:" + p.commentId, p.likes);
          return;
        }
      };

      const onDown = () => {
        authed = false;
        if (ws === socket) ws = null;
        // WS down: polling covers delivery until we reconnect.
        startPolling();
        scheduleReconnect();
      };
      socket.onclose = onDown;
      socket.onerror = () => {
        // onclose follows; handled there.
      };
    };

    // Start: immediate fetch + polling until the socket is live.
    fetchAll();
    startPolling();
    connect();

    const onVisible = () => {
      if (document.hidden) {
        // Pause everything while hidden.
        stopPolling();
        if (reconnectTimer !== null) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        if (ws) {
          try {
            ws.close();
          } catch {}
          ws = null;
        }
        authed = false;
        return;
      }
      // Back to visible: fresh fetch + reconnect immediately.
      fetchAll();
      if (!wsLive()) connect();
      startPolling();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopped = true;
      stopPolling();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      document.removeEventListener("visibilitychange", onVisible);
      if (ws) {
        try {
          ws.close();
        } catch {}
        ws = null;
      }
    };
  }, [isAuthed]);

  return null;
}
