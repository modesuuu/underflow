import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api-client";
import {
  createMcpToken,
  listMcpTokens,
  MCP_DEFAULT_SCOPES,
  missingMcpScopes,
} from "@/features/settings/api";

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/api-client")>();
  return { ...actual, apiFetch: vi.fn() };
});

const mockedFetch = vi.mocked(apiFetch);

describe("createMcpToken", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    mockedFetch.mockResolvedValue({ data: { id: "t1" } });
  });

  it("grants every current read and write scope automatically", async () => {
    expect(MCP_DEFAULT_SCOPES).toEqual([
      "profile:read",
      "collab:read",
      "tasks:read",
      "applicants:read",
      "tasks:write",
      "collab:write",
      "posts:write",
      "applications:write",
    ]);

    await createMcpToken("Claude Desktop local", 30);

    expect(mockedFetch).toHaveBeenCalledTimes(1);
    expect(mockedFetch).toHaveBeenCalledWith("/api/settings/mcp-tokens", {
      method: "POST",
      body: JSON.stringify({
        name: "Claude Desktop local",
        scopes: [
          "profile:read",
          "collab:read",
          "tasks:read",
          "applicants:read",
          "tasks:write",
          "collab:write",
          "posts:write",
          "applications:write",
        ],
        expires_in_days: 30,
      }),
    });
  });
});

describe("listMcpTokens", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
  });

  it("hides revoked tokens from the Settings list", async () => {
    mockedFetch.mockResolvedValue({
      data: [
        { id: "active", status: "active" },
        { id: "revoked", status: "revoked" },
        { id: "expired", status: "expired" },
      ],
    });

    await expect(listMcpTokens()).resolves.toEqual([
      { id: "active", status: "active" },
      { id: "expired", status: "expired" },
    ]);
  });
});


describe("missingMcpScopes", () => {
  it("flags a pre-write connection as needing a reconnect", () => {
    expect(
      missingMcpScopes([
        "profile:read",
        "collab:read",
        "tasks:read",
        "offline_access",
      ]),
    ).toEqual([
      "applicants:read",
      "tasks:write",
      "collab:write",
      "posts:write",
      "applications:write",
    ]);
  });

  it("is empty once a connection carries the full current set", () => {
    expect(missingMcpScopes([...MCP_DEFAULT_SCOPES, "offline_access"])).toEqual(
      [],
    );
  });
});
