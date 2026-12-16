import { describe, expect, it } from "vitest";
import { normalizeLikeState } from "@/features/dashboard/like-store";

describe("normalizeLikeState", () => {
  it("never lets an unlike display a negative count", () => {
    expect(normalizeLikeState({ liked: false, likes: -1 })).toEqual({
      liked: false,
      likes: 0,
    });
  });

  it("reconciles a liked state whose count has not synced yet", () => {
    expect(normalizeLikeState({ liked: true, likes: 0 })).toEqual({
      liked: true,
      likes: 1,
    });
  });

  it("keeps a consistent server count unchanged", () => {
    expect(normalizeLikeState({ liked: true, likes: 12 })).toEqual({
      liked: true,
      likes: 12,
    });
  });
});
