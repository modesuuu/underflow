import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api-client";
import {
  decideAuthorizeRequest,
  getAuthorizeRequest,
  isReadOnlyRequest,
  isSafeRedirectUrl,
  scopeCopy,
} from "@/features/oauth/api";
import {
  listMcpConnections,
  revokeMcpConnection,
} from "@/features/settings/api";

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/api-client")>();
  return { ...actual, apiFetch: vi.fn() };
});

const mockedFetch = vi.mocked(apiFetch);

describe("isSafeRedirectUrl", () => {
  it("accepts https callbacks and http loopback callbacks", () => {
    expect(
      isSafeRedirectUrl("https://claude.ai/api/mcp/auth_callback?code=x"),
    ).toBe(true);
    expect(isSafeRedirectUrl("http://127.0.0.1:8765/callback?code=x")).toBe(
      true,
    );
    expect(isSafeRedirectUrl("http://localhost:3000/callback")).toBe(true);
    expect(isSafeRedirectUrl("http://[::1]:3000/callback")).toBe(true);
  });

  it("rejects plain http, script schemes, and relative urls", () => {
    expect(isSafeRedirectUrl("http://evil.example/callback")).toBe(false);
    expect(isSafeRedirectUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeRedirectUrl("//evil.example/callback")).toBe(false);
    expect(isSafeRedirectUrl("/dashboard")).toBe(false);
    expect(isSafeRedirectUrl("https://user:pass@claude.ai/callback")).toBe(
      false,
    );
    expect(isSafeRedirectUrl("")).toBe(false);
    expect(isSafeRedirectUrl(null)).toBe(false);
  });
});

describe("scopeCopy", () => {
  it("explains the read scopes and offline access in plain words", () => {
    expect(scopeCopy("profile:read").title).toMatch(/profile/i);
    expect(scopeCopy("collab:read").title).toMatch(/collaboration/i);
    expect(scopeCopy("collab:read").title).toMatch(/skills/i);
    expect(scopeCopy("collab:read").detail).toMatch(/custom skills/i);
    expect(scopeCopy("tasks:read").title).toMatch(/tasks/i);
    expect(scopeCopy("tasks:read").detail).toMatch(/planner members/i);
    expect(scopeCopy("tasks:read").detail).toMatch(/roles/i);
    expect(scopeCopy("applicants:read").title).toMatch(/applicants/i);
    expect(scopeCopy("applicants:read").detail).toMatch(
      /cannot accept/i,
    );
    expect(scopeCopy("offline_access").detail).toMatch(/disconnect/i);
  });

  it("explains each write scope with its confirmation step", () => {
    expect(scopeCopy("tasks:write").title).toMatch(/tasks/i);
    expect(scopeCopy("tasks:write").detail).toMatch(/complete/i);
    expect(scopeCopy("tasks:write").detail).toMatch(/reopen/i);
    expect(scopeCopy("tasks:write").detail).toMatch(/planner member roles/i);
    expect(scopeCopy("tasks:write").detail).toMatch(/collaborations you own/i);
    expect(scopeCopy("collab:write").title).toMatch(/collaboration/i);
    expect(scopeCopy("collab:write").title).toMatch(/custom skills/i);
    expect(scopeCopy("collab:write").detail).toMatch(/custom skills/i);
    expect(scopeCopy("posts:write").title).toMatch(/posts/i);
    expect(scopeCopy("applications:write").title).toMatch(/apply/i);
    for (const scope of [
      "tasks:write",
      "collab:write",
      "posts:write",
      "applications:write",
    ]) {
      expect(scopeCopy(scope).detail).toMatch(/preview/i);
      expect(scopeCopy(scope).detail).toMatch(/confirm/i);
    }
  });

  it("never dresses an unknown scope up as read-only", () => {
    const copy = scopeCopy("admin:write");
    expect(copy.title).toContain("admin:write");
    expect(copy.detail).not.toMatch(/read-only/i);
  });
});

describe("isReadOnlyRequest", () => {
  it("treats applicants:read as read-only and any write scope as not", () => {
    expect(
      isReadOnlyRequest(["profile:read", "applicants:read", "offline_access"]),
    ).toBe(true);
    expect(isReadOnlyRequest(["tasks:read", "tasks:write"])).toBe(false);
    expect(isReadOnlyRequest(["applications:write"])).toBe(false);
  });
});

describe("getAuthorizeRequest", () => {
  beforeEach(() => mockedFetch.mockReset());

  it("reads the contract envelope", async () => {
    mockedFetch.mockResolvedValue({
      data: {
        client: {
          name: "Claude",
          uri: "https://claude.ai",
          redirect_host: "claude.ai",
        },
        scopes: ["profile:read", "offline_access"],
        expires_at: "2026-12-12T12:00:00Z",
        user: { username: "raka", name: "Raka" },
      },
    });

    await expect(getAuthorizeRequest("req 1")).resolves.toEqual({
      clientName: "Claude",
      clientUri: "https://claude.ai",
      redirectHost: "claude.ai",
      scopes: ["profile:read", "offline_access"],
      expiresAt: "2026-12-12T12:00:00Z",
      user: { username: "raka", name: "Raka", email: null },
    });
    expect(mockedFetch).toHaveBeenCalledWith(
      "/api/oauth/authorize/req%201",
    );
  });

  it("tolerates a bare payload and space-separated scopes", async () => {
    mockedFetch.mockResolvedValue({
      client: { name: "Local Tool", redirect_uri: "http://127.0.0.1:9/cb" },
      scopes: "collab:read tasks:read collab:read",
    });

    const request = await getAuthorizeRequest("abc");
    expect(request.clientName).toBe("Local Tool");
    expect(request.redirectHost).toBe("127.0.0.1");
    expect(request.scopes).toEqual(["collab:read", "tasks:read"]);
    expect(request.user).toBeNull();
  });
});

describe("decideAuthorizeRequest", () => {
  beforeEach(() => mockedFetch.mockReset());

  it("posts approve and returns the backend redirect", async () => {
    mockedFetch.mockResolvedValue({
      data: { redirect_url: "https://claude.ai/api/mcp/auth_callback?code=1" },
    });

    await expect(decideAuthorizeRequest("r1", "approve")).resolves.toBe(
      "https://claude.ai/api/mcp/auth_callback?code=1",
    );
    expect(mockedFetch).toHaveBeenCalledWith(
      "/api/oauth/authorize/r1/approve",
      { method: "POST", body: JSON.stringify({}) },
    );
  });

  it("refuses an unsafe redirect instead of handing it to navigation", async () => {
    mockedFetch.mockResolvedValue({
      data: { redirect_url: "http://evil.example/steal" },
    });

    await expect(decideAuthorizeRequest("r1", "deny")).rejects.toThrow(
      /redirect/i,
    );
  });
});

describe("mcp connections", () => {
  beforeEach(() => mockedFetch.mockReset());

  it("normalizes connection rows and hides revoked ones", async () => {
    mockedFetch.mockResolvedValue({
      data: [
        {
          id: 7,
          client: { name: "Claude", redirect_host: "claude.ai" },
          scopes: ["profile:read"],
          created_at: "2026-12-01T00:00:00Z",
          last_used_at: null,
          status: "active",
        },
        { id: "gone", client_name: "Old", scopes: [], status: "revoked" },
      ],
    });

    await expect(listMcpConnections()).resolves.toEqual([
      {
        id: "7",
        clientName: "Claude",
        clientUri: null,
        redirectHost: "claude.ai",
        scopes: ["profile:read"],
        createdAt: "2026-12-01T00:00:00Z",
        lastUsedAt: null,
        status: "active",
      },
    ]);
    expect(mockedFetch).toHaveBeenCalledWith("/api/settings/mcp-connections");
  });

  it("revokes by id", async () => {
    mockedFetch.mockResolvedValue({ data: null });
    await revokeMcpConnection("7");
    expect(mockedFetch).toHaveBeenCalledWith(
      "/api/settings/mcp-connections/7",
      { method: "DELETE" },
    );
  });
});
