import { Suspense } from "react";
import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { SearchExplorer } from "@/features/search/components/SearchExplorer";
import { tStatic } from "@/lib/i18n/format";

export const metadata: Metadata = {
  title: "Search",
  description: "Search people, projects, and skills on Underflow.",
};

/** Search-shaped fallback: centered column with result rows,
    mirroring SearchExplorer, instead of a blank page while the
    client explorer mounts. */
function SearchSkeleton() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-8 pb-16 sm:px-6">
      <div className="mx-auto h-3.5 w-48 rounded-sm bg-placeholder" />
      <div className="mt-8 flex flex-col gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-3 py-2.5">
            <div className="size-10 shrink-0 rounded-full bg-placeholder" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="h-3.5 w-32 rounded-sm bg-placeholder" />
              <div className="h-3 w-20 rounded-sm bg-placeholder/60" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function SearchPage() {
  return (
    <AppShell breadcrumbRoot="Tools" breadcrumbLeaf="Search">
      <h1 className="sr-only">{tStatic("search.title")}</h1>
      <Suspense fallback={<SearchSkeleton />}>
        <SearchExplorer />
      </Suspense>
    </AppShell>
  );
}
