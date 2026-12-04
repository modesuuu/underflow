import { describe, expect, it } from "vitest";
import {
  AUTHED_REFETCH_DEDUP_MS,
  shouldSkipAuthedRefetch,
} from "@/features/dashboard/live-poller-utils";

// Login-burst Fix 2B: the WS `authed` refetch is skipped when the
// mount fetch ran just before, so the same data is not downloaded
// twice at login.
describe("shouldSkipAuthedRefetch", () => {
  it("skips when the mount fetch ran a moment ago", () => {
    expect(shouldSkipAuthedRefetch(1000, 1500)).toBe(true);
  });

  it("runs when the last fetch is at the boundary or older", () => {
    expect(
      shouldSkipAuthedRefetch(0, AUTHED_REFETCH_DEDUP_MS),
    ).toBe(false);
    expect(shouldSkipAuthedRefetch(0, 5000)).toBe(false);
  });

  it("runs when fetchAll never ran (last run stamped 0)", () => {
    expect(shouldSkipAuthedRefetch(0, Date.now())).toBe(false);
  });
});
