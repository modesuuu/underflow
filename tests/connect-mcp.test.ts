import { describe, expect, it } from "vitest";
import {
  activeMcpConnections,
  additionalMcpScopes,
  MCP_ALL_SCOPES,
  MCP_DEFAULT_SCOPES,
  resolveMcpServerUrl,
  type McpConnectionRecord,
} from "@/features/settings/api";

describe("resolveMcpServerUrl", () => {
  it("falls back to the dev tunnel URL", () => {
    expect(resolveMcpServerUrl(undefined, undefined)).toBe(
      "https://mcp-underflow.lorem.web.id/mcp",
    );
    expect(resolveMcpServerUrl("  ", undefined)).toBe(
      "https://mcp-underflow.lorem.web.id/mcp",
    );
  });

  it("keeps a configured MCP URL and trims a trailing slash", () => {
    expect(resolveMcpServerUrl("https://mcp.example.com/mcp/")).toBe(
      "https://mcp.example.com/mcp",
    );
  });

  it("corrects a frontend /api URL using the API origin", () => {
    expect(
      resolveMcpServerUrl(
        "https://app.underflow.web.id/api",
        "https://api.underflow.web.id",
      ),
    ).toBe("https://api.underflow.web.id/mcp");
  });

  it("adds /mcp to a configured base URL", () => {
    expect(resolveMcpServerUrl("https://mcp.example.com")).toBe(
      "https://mcp.example.com/mcp",
    );
  });
});

describe("activeMcpConnections", () => {
  const base: McpConnectionRecord = {
    id: "1",
    clientName: "Some AI app",
    clientUri: null,
    redirectHost: null,
    scopes: [],
    createdAt: null,
    lastUsedAt: null,
    status: "active",
  };

  it("keeps every connected client, not just one brand", () => {
    const rows = activeMcpConnections([
      { ...base, id: "a", clientName: "Claude.ai" },
      { ...base, id: "b", clientName: "Gemini" },
      { ...base, id: "c", clientName: "ChatGPT" },
      { ...base, id: "d", clientName: "Local MCP client" },
    ]);
    expect(rows.map((row) => row.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("ignores revoked connections", () => {
    expect(
      activeMcpConnections([{ ...base, status: "revoked" }]),
    ).toEqual([]);
  });
});

describe("MCP scope defaults", () => {
  it("defaults to the three read scopes only", () => {
    expect(MCP_DEFAULT_SCOPES).toEqual([
      "profile:read",
      "collab:read",
      "tasks:read",
    ]);
  });
});

describe("additionalMcpScopes", () => {
  it("lists opt-in access a read-only connection does not carry", () => {
    // A read-only connection is a valid choice, not an error: this
    // only names the extra access available on a reconnect.
    expect(
      additionalMcpScopes([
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
    expect(additionalMcpScopes([...MCP_ALL_SCOPES, "offline_access"])).toEqual(
      [],
    );
  });
});
