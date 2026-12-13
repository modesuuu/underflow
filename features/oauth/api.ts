import { apiFetch } from "@/lib/api-client";

/**
 * OAuth consent for MCP clients, whatever AI app they are. The backend
 * parks an authorization request, sends the user here to approve
 * or deny it, and hands back the client callback URL to navigate
 * to. The frontend never builds that URL itself: it only follows
 * the redirect_url the backend returns, after checking it points
 * at an https host or a loopback address (local MCP clients).
 *
 * The backend is landing in parallel, so responses are read
 * defensively: the contract envelope { data: ... }, a bare
 * payload, and a few field-name variants all normalize into the
 * shapes below. apiFetch already unwraps { success, data }.
 */

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

/** Peel one { data: ... } envelope layer when present. */
export function unwrapData(value: unknown): unknown {
  const record = asRecord(value);
  if (record && "data" in record) return record.data;
  return value;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/** Scopes arrive as an array in the contract; tolerate the
 *  space-separated string form OAuth itself uses on the wire. */
export function normalizeScopes(value: unknown): string[] {
  const scopes = Array.isArray(value)
    ? value.filter(
        (scope): scope is string => typeof scope === "string" && scope !== "",
      )
    : typeof value === "string"
      ? value.split(/[\s,]+/).filter(Boolean)
      : [];
  return [...new Set(scopes)];
}

export interface OAuthClient {
  name: string;
  uri: string | null;
  redirectHost: string | null;
}

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** Normalize a client object (or flat client_name fields) from
 *  either the authorize payload or a connection row. */
export function normalizeClient(
  rawClient: unknown,
  flat?: UnknownRecord | null,
): OAuthClient {
  const client = asRecord(rawClient);
  const name =
    str(client?.name) ??
    str(client?.client_name) ??
    str(flat?.client_name) ??
    "Unknown app";
  const uri =
    str(client?.uri) ?? str(client?.client_uri) ?? str(flat?.client_uri);
  const redirectHost =
    str(client?.redirect_host) ??
    str(flat?.redirect_host) ??
    hostOf(str(client?.redirect_uri) ?? str(flat?.redirect_uri));
  return { name, uri, redirectHost };
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Only follow a backend redirect when it goes to an https host,
 * or to a loopback address over http (a local MCP client catching
 * its own callback). Everything else, plain http included, is
 * refused: a consent page that navigates anywhere it is told is
 * an open-redirect with extra steps.
 */
export function isSafeRedirectUrl(value: unknown): value is string {
  if (typeof value !== "string" || value === "") return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username !== "" || url.password !== "") return false;
  if (url.protocol === "https:") return url.hostname !== "";
  if (url.protocol === "http:") return LOOPBACK_HOSTS.has(url.hostname);
  return false;
}

/** Scopes that only read. offline_access is not a data scope, it
 *  lets the client refresh its access without asking again. */
const READ_ONLY_SCOPES = new Set([
  "profile:read",
  "collab:read",
  "tasks:read",
  "applicants:read",
  "offline_access",
]);

/** True when approving cannot grant any write access. */
export function isReadOnlyRequest(scopes: string[]): boolean {
  return scopes.every((scope) => READ_ONLY_SCOPES.has(scope));
}

/**
 * Least-privilege consent: only these read scopes start checked.
 * Write scopes, applicants:read, and offline_access start off and
 * the user turns each one on. The user can also uncheck a read
 * scope; approving needs at least one scope left checked.
 */
export const DEFAULT_SELECTED_SCOPES = [
  "profile:read",
  "collab:read",
  "tasks:read",
] as const;

const WRITE_SCOPES = [
  "tasks:write",
  "collab:write",
  "posts:write",
  "applications:write",
] as const;

const KNOWN_SCOPES = new Set<string>([
  ...DEFAULT_SELECTED_SCOPES,
  ...WRITE_SCOPES,
  "applicants:read",
  "offline_access",
]);

/** Scopes checked when the consent screen loads: the requested
 *  read scopes, in a stable order. Nothing else is ever checked
 *  for the user, unknown scopes included. */
export function defaultSelectedScopes(requested: string[]): string[] {
  const asked = new Set(requested);
  return DEFAULT_SELECTED_SCOPES.filter((scope) => asked.has(scope));
}

/** Write and applicants access can change or expose more, so the
 *  consent screen marks them. An unknown scope is marked too: it
 *  is never presented as harmless. */
export function isKnownScope(scope: string): boolean {
  return KNOWN_SCOPES.has(scope);
}

export function isSensitiveScope(scope: string): boolean {
  return (
    scope === "applicants:read" ||
    (WRITE_SCOPES as readonly string[]).includes(scope) ||
    !KNOWN_SCOPES.has(scope)
  );
}

export type ScopeGroupId = "read" | "write" | "applicants" | "offline" | "other";

export interface ScopeGroup {
  id: ScopeGroupId;
  title: string;
  note: string;
  scopes: string[];
}

const SCOPE_GROUPS: {
  id: ScopeGroupId;
  title: string;
  note: string;
  scopes: readonly string[];
}[] = [
  {
    id: "read",
    title: "Read",
    note: "Checked for you. Uncheck anything you do not want to share.",
    scopes: DEFAULT_SELECTED_SCOPES,
  },
  {
    id: "write",
    title: "Write",
    note: "Off by default. Turn on only what you want it to change, after a preview you confirm.",
    scopes: WRITE_SCOPES,
  },
  {
    id: "applicants",
    title: "Applicants",
    note: "Off by default. This is other people's applications to your collaborations.",
    scopes: ["applicants:read"],
  },
  {
    id: "offline",
    title: "Stay connected",
    note: "Off by default. Without it, the app has to ask you to reconnect sooner.",
    scopes: ["offline_access"],
  },
];

/** Requested scopes grouped for the consent picker, empty groups
 *  omitted. Unknown scopes land in their own group at the end,
 *  unchecked like every other opt-in. */
export function groupRequestedScopes(requested: string[]): ScopeGroup[] {
  const asked = new Set(requested);
  const groups: ScopeGroup[] = SCOPE_GROUPS.map((group) => ({
    id: group.id,
    title: group.title,
    note: group.note,
    scopes: group.scopes.filter((scope) => asked.has(scope)),
  })).filter((group) => group.scopes.length > 0);
  const unknown = [...asked].filter((scope) => !KNOWN_SCOPES.has(scope));
  if (unknown.length > 0) {
    groups.push({
      id: "other",
      title: "Other access",
      note: "Off by default. Only turn this on if you know what it does.",
      scopes: unknown,
    });
  }
  return groups;
}

const SCOPE_COPY: Record<string, { title: string; detail: string }> = {
  "profile:read": {
    title: "Read your profile",
    detail:
      "Your name, username, photo, bio, and skills. Your email stays private.",
  },
  "collab:read": {
    title: "Search and read collaborations and skills",
    detail:
      "Open collaborations, plus the ones you own or joined, and the standard skills and your own custom skills. Group links stay private.",
  },
  "tasks:read": {
    title: "Read your tasks and planner members",
    detail:
      "Tasks assigned to you or created by you, with their due dates, plus planner members and their roles in collaborations you belong to.",
  },
  "applicants:read": {
    title: "Read applicants to your collaborations",
    detail:
      "See who applied to collaborations you own so you can review them yourself. It cannot accept applicants for you.",
  },
  "tasks:write": {
    title: "Create and update tasks and planner roles",
    detail:
      "Create tasks, edit them, mark them complete, or reopen them in collaborations you can access, and change planner member roles in collaborations you own. It shows a preview and asks you to confirm before anything changes.",
  },
  "collab:write": {
    title: "Create collaborations and custom skills",
    detail:
      "Create a new collaboration for you and add your own custom skills. It shows a preview and asks you to confirm before anything is created.",
  },
  "posts:write": {
    title: "Create posts",
    detail:
      "Write a post for you. It shows a preview and asks you to confirm before anything is posted.",
  },
  "applications:write": {
    title: "Apply to collaborations",
    detail:
      "Send an application to join a collaboration for you. It shows a preview and asks you to confirm before anything is sent.",
  },
  offline_access: {
    title: "Stay connected",
    detail:
      "Keep working when you are not signed in, without asking you each time. You can disconnect it in Settings whenever you want.",
  },
};

/** Plain-language label for one scope. Unknown scopes show their
 *  raw name and are never described as read-only. */
export function scopeCopy(scope: string): { title: string; detail: string } {
  return (
    SCOPE_COPY[scope] ?? {
      title: scope,
      detail: "Access requested by the app.",
    }
  );
}

export interface AuthorizeRequest {
  clientName: string;
  clientUri: string | null;
  redirectHost: string | null;
  scopes: string[];
  expiresAt: string | null;
  user: { username: string | null; name: string | null; email: string | null } | null;
}

export async function getAuthorizeRequest(
  requestId: string,
): Promise<AuthorizeRequest> {
  const res = await apiFetch<unknown>(
    `/api/oauth/authorize/${encodeURIComponent(requestId)}`,
  );
  const payload = asRecord(unwrapData(res)) ?? {};
  const client = normalizeClient(payload.client, payload);
  const rawUser = asRecord(payload.user);
  const user = rawUser
    ? {
        username: str(rawUser.username),
        name: str(rawUser.name) ?? str(rawUser.full_name),
        email: str(rawUser.email),
      }
    : null;
  return {
    clientName: client.name,
    clientUri: client.uri,
    redirectHost: client.redirectHost,
    scopes: normalizeScopes(payload.scopes),
    expiresAt: str(payload.expires_at),
    user:
      user && (user.username || user.name || user.email) ? user : null,
  };
}

/**
 * Approve or deny, then hand back the callback URL the backend
 * built (with the code, or the access_denied error). The caller
 * navigates to it. An unsafe or missing redirect throws instead,
 * so the page stays put and says so.
 *
 * Approving sends the checked scopes explicitly. An empty
 * selection never reaches the backend: it would grant nothing,
 * and the backend rejects it rather than granting everything.
 */
export async function decideAuthorizeRequest(
  requestId: string,
  decision: "approve" | "deny",
  selectedScopes?: string[],
): Promise<string> {
  const scopes = [...new Set(selectedScopes ?? [])];
  if (decision === "approve" && scopes.length === 0) {
    throw new Error(
      "Select at least one permission to approve, or deny the request.",
    );
  }
  const res = await apiFetch<unknown>(
    `/api/oauth/authorize/${encodeURIComponent(requestId)}/${decision}`,
    {
      method: "POST",
      body: JSON.stringify(decision === "approve" ? { scopes } : {}),
    },
  );
  const payload = asRecord(unwrapData(res)) ?? {};
  const redirectUrl =
    str(payload.redirect_url) ?? str(payload.redirectUrl) ?? str(payload.url);
  if (!isSafeRedirectUrl(redirectUrl)) {
    throw new Error(
      "The server returned a redirect we do not trust, so nothing was sent. Try again from the app.",
    );
  }
  return redirectUrl;
}
