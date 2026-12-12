import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api-client";
import { createMcpToken, listMcpTokens } from "@/features/settings/api";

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

  it("sends the selected scopes in the create payload", async () => {
    await createMcpToken("Claude Desktop local", 30, [
      "profile:read",
      "collab:read",
      "tasks:read",
    ]);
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

  it("sends only the profile scope when that is all that is selected", async () => {
    await createMcpToken("Profile only", 7, ["profile:read"]);
    expect(mockedFetch).toHaveBeenCalledWith("/api/settings/mcp-tokens", {
      method: "POST",
      body: JSON.stringify({
        name: "Profile only",
        scopes: ["profile:read"],
        expires_in_days: 7,
      }),
    });
  });

  it("never calls the API with no scopes selected", async () => {
    await expect(createMcpToken("Nothing", 30, [])).rejects.toThrow();
    expect(mockedFetch).not.toHaveBeenCalled();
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
