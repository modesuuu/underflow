import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMyCollabProjects } from "@/features/my-collaborations/api";
import { getSessionUser } from "@/features/auth/session";
import { refreshOwnedCollabs } from "@/features/planner/collab-status";

vi.mock("@/features/my-collaborations/api", () => ({
  getMyCollabProjects: vi.fn(),
}));
vi.mock("@/features/auth/session", () => ({
  getSessionUser: vi.fn(),
}));

const mockedProjects = vi.mocked(getMyCollabProjects);
const mockedSessionUser = vi.mocked(getSessionUser);

/**
 * Zombie-poller guard (login-burst Fix 3): refreshOwnedCollabs must
 * never fire the API call without a session — a stale tab whose
 * token is gone would otherwise 401 forever on the 60s interval.
 */
describe("refreshOwnedCollabs", () => {
  beforeEach(() => {
    mockedProjects.mockReset();
    mockedSessionUser.mockReset();
  });

  it("does not fetch when there is no session", async () => {
    mockedSessionUser.mockReturnValue(null);
    mockedProjects.mockResolvedValue([]);
    await refreshOwnedCollabs();
    expect(mockedProjects).not.toHaveBeenCalled();
  });

  it("fetches once when a session exists", async () => {
    mockedSessionUser.mockReturnValue({
      id: "u1",
      username: "u1",
      email: "u1@example.com",
      name: "U One",
      provider: "password",
    });
    mockedProjects.mockResolvedValue([]);
    await refreshOwnedCollabs();
    expect(mockedProjects).toHaveBeenCalledTimes(1);
  });
});
