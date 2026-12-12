import { apiFetch, type ApiEnvelope } from "@/lib/api-client";
import {
  normalizeClient,
  normalizeScopes,
  unwrapData,
} from "@/features/oauth/api";

/**
 * PUT /api/profiles/me with the photo fields only — the backend
 * updates just the fields present in the body, so a photo change
 * never touches the name or social links. The URL and public
 * id come from the direct-to-Cloudinary upload (uploadImage in
 * features/dashboard/api.ts).
 */
export async function updateProfilePhoto(
  url: string,
  publicId: string,
): Promise<void> {
  await apiFetch<ApiEnvelope<unknown>>("/api/profiles/me", {
    method: "PUT",
    body: JSON.stringify({
      photo_profile_url: url,
      photo_profile_public_id: publicId,
    }),
  });
}

/** One stored social / portfolio link (a backend social_media row). */
export interface ProfileLink {
  platform: string;
  url: string;
}

/** Everything the Settings → Profile form edits, loaded and saved
 *  as one payload: the backend updates only the fields present and
 *  wraps the whole PUT in a transaction, so the page's single Save
 *  button is atomic — nothing half-saves. */
export interface ProfileFormData {
  fullName: string;
  profileDetail: string;
  links: ProfileLink[];
  /** Ids of the skills shown on the profile (the user_skill
   *  selection). Sent as `skills` on save: the backend syncs
   *  the pivot to exactly this list in the same transaction. */
  skillIds: string[];
}

interface BackendMe {
  full_name?: string;
  bio?: string;
  profile_detail?: string;
  social_media?: ProfileLink[];
  skills?: { id: string }[];
}

export async function getProfileForm(): Promise<ProfileFormData> {
  const res = await apiFetch<ApiEnvelope<BackendMe>>("/api/profiles/me");
  return {
    fullName: res.data?.full_name ?? "",
    profileDetail: res.data?.profile_detail ?? "",
    links: res.data?.social_media ?? [],
    skillIds: (res.data?.skills ?? []).map((s) => s.id),
  };
}

export async function updateProfileForm(
  data: ProfileFormData,
): Promise<void> {
  await apiFetch<ApiEnvelope<unknown>>("/api/profiles/me", {
    method: "PUT",
    body: JSON.stringify({
      full_name: data.fullName,
      profile_detail: data.profileDetail,
      social_media: data.links,
      skills: data.skillIds,
    }),
  });
}


/** Notification preferences (audit P1 #14). */
export interface NotificationPreferences {
  likes: boolean;
  comments: boolean;
  applications: boolean;
  collab_status: boolean;
}

const DEFAULT_PREFS: NotificationPreferences = {
  likes: true,
  comments: true,
  applications: true,
  collab_status: true,
};

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const res = await apiFetch<ApiEnvelope<NotificationPreferences>>(
    "/api/settings/notification-preferences",
  );
  return res.data ?? DEFAULT_PREFS;
}

export async function updateNotificationPreferences(
  patchBody: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const res = await apiFetch<ApiEnvelope<NotificationPreferences>>(
    "/api/settings/notification-preferences",
    { method: "PUT", body: JSON.stringify(patchBody) },
  );
  return res.data ?? DEFAULT_PREFS;
}

/** DELETE /api/account (audit P1 #14); the payload carries the
 *  confirmation the account's sign-in method requires. */
export async function deleteAccount(
  payload: Record<string, string>,
): Promise<void> {
  await apiFetch<ApiEnvelope<unknown>>("/api/account", {
    method: "DELETE",
    body: JSON.stringify(payload),
  });
}

/** Scopes an MCP token or connected app can carry today. The
 *  backend rejects anything outside this allowlist. */
export type McpScope =
  | "profile:read"
  | "collab:read"
  | "tasks:read"
  | "applicants:read"
  | "tasks:write"
  | "collab:write"
  | "posts:write"
  | "applications:write";

/** Every token created from Settings gets the full current set,
 *  read and write. There is no per-token scope picker and no
 *  checkboxes: write tools show a preview and wait for the user
 *  to confirm in the MCP client before they change anything.
 *  Existing tokens and connections keep the scopes they were
 *  approved with, so an older one needs a fresh token or a
 *  reconnect to pick up new scopes. */
export const MCP_DEFAULT_SCOPES = [
  "profile:read",
  "collab:read",
  "tasks:read",
  "applicants:read",
  "tasks:write",
  "collab:write",
  "posts:write",
  "applications:write",
] as const satisfies readonly McpScope[];

/** Current scopes a token or connection does not carry yet. A
 *  non-empty result means it was approved before those scopes
 *  existed and needs a reconnect (or a fresh token) to use them. */
export function missingMcpScopes(scopes: string[]): McpScope[] {
  const granted = new Set(scopes);
  return MCP_DEFAULT_SCOPES.filter((scope) => !granted.has(scope));
}

/** MCP personal access token metadata. The raw token is only
 *  returned once by createMcpToken and is never stored by the UI. */
export interface McpTokenRecord {
  id: string;
  name: string;
  client_name: string | null;
  token_prefix: string;
  scopes: string[];
  expires_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
  status: "active" | "expired" | "revoked";
}

export interface CreatedMcpToken extends McpTokenRecord {
  raw_token: string;
}

export async function listMcpTokens(): Promise<McpTokenRecord[]> {
  const res = await apiFetch<ApiEnvelope<McpTokenRecord[]>>(
    "/api/settings/mcp-tokens",
  );
  // Revoked tokens are gone for good; the Settings list only shows
  // tokens that still exist (active or expired).
  return (res.data ?? []).filter((token) => token.status !== "revoked");
}

export async function createMcpToken(
  name: string,
  expiresInDays: number,
): Promise<CreatedMcpToken> {
  const res = await apiFetch<ApiEnvelope<CreatedMcpToken>>(
    "/api/settings/mcp-tokens",
    {
      method: "POST",
      body: JSON.stringify({
        name,
        scopes: [...MCP_DEFAULT_SCOPES],
        expires_in_days: expiresInDays,
      }),
    },
  );
  if (!res.data) throw new Error("Token was not returned by the server.");
  return res.data;
}

export async function revokeMcpToken(id: string): Promise<void> {
  await apiFetch<ApiEnvelope<unknown>>(
    `/api/settings/mcp-tokens/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

/** One app connected through OAuth consent (Settings, Account).
 *  Revoking it cuts the app's access right away. */
export interface McpConnectionRecord {
  id: string;
  clientName: string;
  clientUri: string | null;
  redirectHost: string | null;
  scopes: string[];
  createdAt: string | null;
  lastUsedAt: string | null;
  status: string;
}

function connectionRows(value: unknown): Record<string, unknown>[] {
  const data = unwrapData(value);
  const list = Array.isArray(data)
    ? data
    : Array.isArray((data as { connections?: unknown })?.connections)
      ? ((data as { connections: unknown[] }).connections as unknown[])
      : Array.isArray((data as { items?: unknown })?.items)
        ? ((data as { items: unknown[] }).items as unknown[])
        : [];
  return list.filter(
    (row): row is Record<string, unknown> =>
      row !== null && typeof row === "object",
  );
}

export async function listMcpConnections(): Promise<McpConnectionRecord[]> {
  const res = await apiFetch<unknown>("/api/settings/mcp-connections");
  return connectionRows(res)
    .map((row) => {
      const client = normalizeClient(row.client, row);
      return {
        id: String(row.id ?? ""),
        clientName: client.name,
        clientUri: client.uri,
        redirectHost: client.redirectHost,
        scopes: normalizeScopes(row.scopes),
        createdAt:
          typeof row.created_at === "string" ? row.created_at : null,
        lastUsedAt:
          typeof row.last_used_at === "string" ? row.last_used_at : null,
        status: typeof row.status === "string" ? row.status : "active",
      };
    })
    .filter((row) => row.id !== "" && row.status !== "revoked");
}

export async function revokeMcpConnection(id: string): Promise<void> {
  await apiFetch<ApiEnvelope<unknown>>(
    `/api/settings/mcp-connections/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

/** Public MCP endpoint shown in Settings for Claude.ai custom
 *  connectors. NEXT_PUBLIC_MCP_URL wins when set; the fallback is
 *  the current dev tunnel so the showcase flow works out of the
 *  box. A configured base URL gets /mcp appended. */
export function resolveMcpServerUrl(
  configured: string | undefined = process.env.NEXT_PUBLIC_MCP_URL,
): string {
  const value = configured?.trim().replace(/\/+$/, "");
  if (!value) return "https://mcp-underflow.lorem.web.id/mcp";
  return value.endsWith("/mcp") ? value : `${value}/mcp`;
}

/** The active Claude connection, if the user already approved one
 *  on the consent screen. Matched loosely because CIMD/DCR client
 *  names vary; revoked rows never count as connected. */
export function findClaudeConnection(
  connections: McpConnectionRecord[],
): McpConnectionRecord | null {
  return (
    connections.find((connection) => {
      if (connection.status === "revoked") return false;
      const haystack = [
        connection.clientName,
        connection.clientUri ?? "",
        connection.redirectHost ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes("claude");
    }) ?? null
  );
}
