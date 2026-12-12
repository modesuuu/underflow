import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api-client";
import {
  createMcpToken,
  listMcpTokens,
  MCP_READ_ONLY_SCOPES,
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

  it("grants exactly the current read-only scopes automatically", async () => {
    expect(MCP_READ_ONLY_SCOPES).toEqual([
      "profile:read",
      "collab:read",
      "tasks:read",
    ]);

    await createMcpToken("Claude Desktop local", 30);

    expect(mockedFetch).toHaveBeenCalledTimes(1);
    expect(mockedFetch).toHaveBeenCalledWith("/api/settings/mcp-tokens", {
      method: "POST",
      body: JSON.stringify({
        name: "Claude Desktop local",
        scopes: ["profile:read", "collab:read", "tasks:read"],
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
