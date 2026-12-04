import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api-client";
import {
  isKickMessageValid,
  kickCollabMember,
} from "@/features/collaborations/api";

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/api-client")>();
  return { ...actual, apiFetch: vi.fn() };
});

const mockedFetch = vi.mocked(apiFetch);

describe("kickCollabMember", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    mockedFetch.mockResolvedValue({ data: null });
  });

  it("posts the message to the kick endpoint", async () => {
    await kickCollabMember("c1", "u2", "You missed every deadline.");
    expect(mockedFetch).toHaveBeenCalledTimes(1);
    expect(mockedFetch).toHaveBeenCalledWith(
      "/api/collab/c1/members/u2/kick",
      { method: "POST", body: JSON.stringify({ message: "You missed every deadline." }) },
    );
  });

  it("trims the message before sending", async () => {
    await kickCollabMember("c1", "u2", "  No reply in two weeks.  ");
    expect(mockedFetch).toHaveBeenCalledWith(
      "/api/collab/c1/members/u2/kick",
      { method: "POST", body: JSON.stringify({ message: "No reply in two weeks." }) },
    );
  });

  it("never calls the API with an empty message", async () => {
    await expect(kickCollabMember("c1", "u2", "   ")).rejects.toThrow();
    expect(mockedFetch).not.toHaveBeenCalled();
  });
});

describe("isKickMessageValid", () => {
  it("rejects empty and whitespace-only messages", () => {
    expect(isKickMessageValid("")).toBe(false);
    expect(isKickMessageValid("   ")).toBe(false);
  });

  it("accepts a message with real text", () => {
    expect(isKickMessageValid("You missed every deadline.")).toBe(true);
  });
});
