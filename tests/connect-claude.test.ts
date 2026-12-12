import { describe, expect, it } from "vitest";
import {
  findClaudeConnection,
  resolveMcpServerUrl,
  type McpConnectionRecord,
} from "@/features/settings/api";

describe("resolveMcpServerUrl", () => {
  it("falls back to the dev tunnel URL", () => {
    expect(resolveMcpServerUrl(undefined)).toBe(
      "https://mcp-underflow.lorem.web.id/mcp",
    );
    expect(resolveMcpServerUrl("  ")).toBe(
      "https://mcp-underflow.lorem.web.id/mcp",
    );
  });

  it("keeps a configured MCP URL and trims a trailing slash", () => {
    expect(resolveMcpServerUrl("https://mcp.example.com/mcp/")).toBe(
      "https://mcp.example.com/mcp",
    );
  });

  it("adds /mcp to a configured base URL", () => {
    expect(resolveMcpServerUrl("https://mcp.example.com")).toBe(
      "https://mcp.example.com/mcp",
    );
  });
});

describe("findClaudeConnection", () => {
  const base: McpConnectionRecord = {
    id: "1",
    clientName: "Other client",
    clientUri: null,
    redirectHost: null,
    scopes: [],
    createdAt: null,
    lastUsedAt: null,
    status: "active",
  };

  it("finds Claude by client name, URI, or redirect host", () => {
    expect(
      findClaudeConnection([{ ...base, clientName: "Claude.ai" }])?.id,
    ).toBe("1");
    expect(
      findClaudeConnection([
        { ...base, clientUri: "https://claude.ai" },
      ])?.id,
    ).toBe("1");
    expect(
      findClaudeConnection([{ ...base, redirectHost: "claude.ai" }])?.id,
    ).toBe("1");
  });

  it("ignores other and revoked connections", () => {
    expect(findClaudeConnection([base])).toBeNull();
    expect(
      findClaudeConnection([
        { ...base, clientName: "Claude", status: "revoked" },
      ]),
    ).toBeNull();
  });
});
