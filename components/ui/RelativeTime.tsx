"use client";

import { useEffect, useState } from "react";
import {
  formatRelativeAgo,
  parseServerTime,
  type Lang,
} from "@/lib/i18n/format";

/**
 * Live relative timestamp ("12s ago" -> "5m ago" -> "3h ago").
 *
 * Only this tiny label re-renders, never the card around it.
 * The timer matches the label's own resolution: every second
 * while the post is under a minute old, then aligned to the
 * next minute, then the next hour. After a day the label is
 * coarse enough that it stops ticking and refreshes with the
 * next data load instead.
 */
export function RelativeTime({
  iso,
  fallback,
  lang,
  className,
}: {
  iso?: string;
  fallback: string;
  lang: Lang;
  className?: string;
}) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!iso) return;
    const created = parseServerTime(iso).getTime();
    if (Number.isNaN(created)) return;

    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const age = Date.now() - created;
      let delay: number | null = null;
      if (age < 60_000) {
        // Next whole second of age.
        delay = 1_000 - (age % 1_000);
      } else if (age < 3_600_000) {
        delay = 60_000 - (age % 60_000);
      } else if (age < 86_400_000) {
        delay = 3_600_000 - (age % 3_600_000);
      }
      if (delay === null) return;
      timer = setTimeout(() => {
        setTick((n) => n + 1);
        schedule();
      }, delay + 20);
    };
    schedule();
    return () => clearTimeout(timer);
  }, [iso]);

  const label = iso ? formatRelativeAgo(iso, lang) || fallback : fallback;
  return (
    <span className={className} title={iso ? parseServerTime(iso).toLocaleString() : undefined}>
      {label}
    </span>
  );
}
