import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatRelativeAgo,
  formatShortAgo,
  parseServerTime,
} from "@/lib/i18n/format";

describe("parseServerTime", () => {
  const expected = Date.UTC(2026, 11, 9, 12, 59, 0);

  it("treats a timezone-less backend DATETIME as UTC", () => {
    expect(parseServerTime("2026-12-09 12:59:00").getTime()).toBe(expected);
  });

  it("keeps fractional seconds in a timezone-less backend DATETIME", () => {
    expect(parseServerTime("2026-12-09 12:59:00.123").getTime()).toBe(
      expected + 123,
    );
  });

  it("does not reinterpret ISO strings that already carry a timezone", () => {
    expect(parseServerTime("2026-12-09T12:59:00Z").getTime()).toBe(expected);
    expect(parseServerTime("2026-12-09T19:59:00+07:00").getTime()).toBe(
      expected,
    );
  });

  it("leaves date-only and invalid strings to native Date parsing", () => {
    expect(parseServerTime("2026-12-09").getTime()).toBe(
      new Date("2026-12-09").getTime(),
    );
    expect(Number.isNaN(parseServerTime("not-a-date").getTime())).toBe(true);
  });
});

describe("formatShortAgo", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows a just-sent UTC backend timestamp as new", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 9, 12, 59, 30)));

    expect(formatShortAgo("2026-12-09 12:59:00", "id")).toBe("baru");
    expect(formatShortAgo("2026-12-09 12:59:00", "en")).toBe("now");
  });
});

describe("formatRelativeAgo", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts seconds, minutes, hours, and days before falling back to a date", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 17, 12, 30, 0)));

    expect(formatRelativeAgo("2026-12-17 12:29:48", "en")).toBe("12s ago");
    expect(formatRelativeAgo("2026-12-17 12:25:00", "en")).toBe("5m ago");
    expect(formatRelativeAgo("2026-12-17 09:30:00", "en")).toBe("3h ago");
    expect(formatRelativeAgo("2026-12-15 12:30:00", "en")).toBe("2d ago");
    expect(formatRelativeAgo("2026-11-01 12:30:00", "en")).toBe("1 Nov");
    expect(formatRelativeAgo("2026-12-17 12:29:48", "id")).toBe("12 dtk lalu");
    expect(formatRelativeAgo("2026-12-17 12:25:00", "id")).toBe("5 mnt lalu");
  });
});
