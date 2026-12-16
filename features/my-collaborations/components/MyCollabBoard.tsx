"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { clearToolbar, useMyCollabToolbar } from "../toolbar-store";
import { KanbanCard } from "./KanbanCard";
import { MY_COLLAB_CATEGORIES } from "../types";
import type {
  MyCollabCategory,
  MyCollabCategorySlug,
  MyCollabProject,
} from "../types";
import { groupMyCollabBoard } from "../columns";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import type { DictKey } from "@/lib/i18n/dictionary";

const COL_LABEL: Record<string, DictKey> = {
  "not-started": "mycollab.colActive",
  pending: "mycollab.colPending",
  complete: "mycollab.colComplete",
  owned: "mycollab.colOwned",
  revise: "mycollab.statusRevise",
};

interface MyCollabBoardProps {
  projects: MyCollabProject[];
  /** The signed-in user: the Owned column keys off it. */
  myUserId: string | null;
}

/**
 * The user's project board, redesigned 2026-11-10 as a weihu-style
 * Kanban (user order: "redesign lagi kaya gini", "harus bener-bener
 * mirip"). Four columns: three by joined status plus Owned
 * (the user's own projects, any status — it replaced the
 * Revise column at his order 2026-11-13; see ../columns for
 * the partition model). The status chips are gone
 * because the columns ARE the filter, and the header stats are
 * gone because each column header shows its count and links to
 * its category page. The search pill moved to the TopBar (user
 * order 2026-11-10) and filters cards across all columns via
 * the shared toolbar store. New Project stays off this board by
 * 2026-11-09 removal order, so the columns carry no "+" button
 * and no kebab — no dead controls. A column header chevron
 * collapses that column. The scoop + arc from the 2026-11-10
 * card-shape rounds are retired: weihu cards are plain rounded
 * rectangles, and the redesign follows the reference.
 */
/** How many cards a column previews before the View more button. */
const PREVIEW_LIMIT = 4;

export function MyCollabBoard({ projects, myUserId }: MyCollabBoardProps) {
  const { t } = useLanguage();
  const { query } = useMyCollabToolbar();
  const [openMenu, setOpenMenu] = useState<MyCollabCategorySlug | null>(null);

  // Reset the shared search on unmount so each visit starts
  // fresh (same pattern as the collaborations grid).
  useEffect(() => () => clearToolbar(), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q)
    );
  }, [projects, query]);


  const clearSearch = clearToolbar;

  const bySlug = new Map<MyCollabCategorySlug, MyCollabCategory>(
    MY_COLLAB_CATEGORIES.map((c) => [c.slug, c])
  );

  // Columns partition the (search-filtered) list with a global
  // pastel offset, so the 5 tints cycle across the whole board.
  const columns = groupMyCollabBoard(filtered, myUserId).flatMap((col) => {
    const cat = bySlug.get(col.slug);
    return cat ? [{ ...col, cat }] : [];
  });

  const totalCount = projects.length;
  const statusCount = groupMyCollabBoard(projects, myUserId).filter(
    (c) => c.projects.length > 0
  ).length;

  return (
    <div className="flex flex-col gap-6">
      {/* Header — title + subtitle. The search pill moved to the
          TopBar (user order 2026-11-10); no stats, no chips: the
          columns carry the counts and the status filter. */}
      <div className="flex flex-col gap-1">
        <h1 className="text-[40px] leading-none font-semibold tracking-tight text-ink uppercase">
          {t("nav.myCollaborations")}
        </h1>
        <p className="text-sm text-muted">
          {t("mycollab.headerStats", { total: totalCount, statuses: statusCount })}
          {query.trim() !== "" &&
            t("mycollab.matching", { count: filtered.length, query: query.trim() })}
        </p>
      </div>

      {/* Kanban — one column per status. Columns stack on phones,
          two-up on tablets, four-up on desktop. */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg bg-bg px-6 py-14 text-center">
          <span className="flex size-11 items-center justify-center rounded-full bg-surface">
            <Icon name="search" size={20} className="text-muted" />
          </span>
          <p className="text-base font-semibold text-ink">
            {query.trim() ? t("mycollab.noMatchTitle") : t("planner.noProjectsTitle")}
          </p>
          <p className="max-w-sm text-sm text-muted">
            {query.trim() ? t("mycollab.noMatchBody") : t("planner.noProjectsBody")}
          </p>
          {query.trim() && (
            <button
              type="button"
              onClick={clearSearch}
              className="pressable mt-2 cursor-pointer rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              {t("mycollab.clearSearchBtn")}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-4 xl:divide-x xl:divide-line">
          {columns.map(({ slug, cat, projects: columnProjects, startIndex }) => {
            const colLabel = t(COL_LABEL[slug] ?? "mycollab.colActive");
            return (
              <section
                key={slug}
                aria-label={colLabel}
                className="flex flex-col gap-3 rounded-lg border border-line bg-bg p-3"
              >
                <div className="flex items-center gap-1.5 px-1 pt-1">
                  <Link
                    href={`/my-collaborations/${slug}`}
                    className="kanban-tag rounded-full px-3 py-1 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                  >
                    {colLabel}
                  </Link>
                  <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-on-accent tabular-nums">
                    {columnProjects.length}
                  </span>
                  <div className="relative ms-auto">
                    <button
                      type="button"
                      aria-label={t("mycollab.moreActionsFor", { label: colLabel })}
                      aria-expanded={openMenu === slug}
                      onClick={() =>
                        setOpenMenu(openMenu === slug ? null : slug)
                      }
                      className="flex size-6 cursor-pointer items-center justify-center rounded-md text-muted transition hover:bg-bg hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                    >
                      <Icon name="dots-vertical-rounded" size={18} />
                    </button>
                    {openMenu === slug && (
                      <>
                        <div
                          aria-hidden="true"
                          onClick={() => setOpenMenu(null)}
                          className="fixed inset-0 z-10 cursor-default"
                        />
                        <div className="absolute right-0 top-full z-20 mt-1 w-44 rounded-lg border border-line bg-surface p-1 shadow-lg">
                          <Link
                            href={`/my-collaborations/${slug}`}
                            onClick={() => setOpenMenu(null)}
                            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink transition-colors hover:bg-bg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                          >
                            {t("mycollab.viewAllProjects")}
                          </Link>
                        </div>
                      </>
                    )}
                  </div>
                </div>
                  <div className="flex flex-col gap-3">
                    {columnProjects.length === 0 ? (
                      <p className="px-1 py-3 text-center text-[13px] text-muted">
                        {t("mycollab.noMatchInStatus")}
                      </p>
                    ) : (
                      columnProjects.slice(0, PREVIEW_LIMIT).map((p, i) => (
                        <KanbanCard
                          key={p.id}
                          project={p}
                          index={startIndex + i}
                        />
                      ))
                    )}
                    {columnProjects.length > 0 && (
                      <Link
                        href={`/my-collaborations/${slug}`}
                        className="flex h-10 items-center justify-center gap-1 rounded-lg bg-bg text-sm font-medium text-muted transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                      >
                        {columnProjects.length > PREVIEW_LIMIT
                          ? t("mycollab.viewMoreCount", {
                              count: columnProjects.length - PREVIEW_LIMIT,
                            })
                          : t("mycollab.viewMore")}
                        <Icon name="chevron-down" size={16} />
                      </Link>
                    )}
                  </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
