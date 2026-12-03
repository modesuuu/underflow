/**
 * Workspace-shaped skeleton for the Circle page: zone sidebar,
 * header, mobile zone switcher, message rows, composer, and the
 * members panel. Used by app/circle/loading.tsx (route load) and
 * by CircleWorkspace while the circles store is still empty, so
 * both show the same shape instead of plain "loading" text.
 *
 * No left rail: the far-left circle rail was removed 2026-11-26
 * and the circles live in the sidebar submenu, so a rail here
 * would be a skeleton of a layout that never appears.
 */
export function CircleMessageRowsSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4 sm:px-6">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-start gap-3">
          <div className="size-9 shrink-0 rounded-full bg-placeholder" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="h-3 w-24 rounded bg-placeholder" />
            <div className="h-3.5 w-full max-w-md rounded bg-placeholder/70" />
            <div className="h-3.5 w-2/3 max-w-sm rounded bg-placeholder/70" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CircleWorkspaceSkeleton() {
  return (
    <div className="relative flex min-h-0 flex-1">
      {/* Zone sidebar (desktop) */}
      <div className="hidden w-[260px] shrink-0 flex-col gap-3 border-r border-line p-4 lg:flex">
        <div className="h-5 w-3/4 rounded bg-placeholder" />
        <div className="h-3 w-1/2 rounded bg-placeholder" />
        <div className="mt-4 flex flex-col gap-2">
          <div className="h-9 rounded-lg bg-placeholder" />
          <div className="h-9 rounded-lg bg-placeholder" />
          <div className="h-9 rounded-lg bg-placeholder/60" />
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Zone header */}
        <div className="flex h-[52px] shrink-0 items-center gap-2 border-b border-line px-4">
          <div className="h-5 w-32 rounded bg-placeholder" />
          <div className="flex-1" />
          <div className="size-9 rounded-lg bg-placeholder/60" />
        </div>
        {/* Mobile zone switcher */}
        <div className="flex gap-1.5 overflow-x-auto px-4 py-2.5 lg:hidden">
          <div className="h-8 w-24 shrink-0 rounded-full bg-placeholder" />
          <div className="h-8 w-20 shrink-0 rounded-full bg-placeholder/60" />
          <div className="h-8 w-28 shrink-0 rounded-full bg-placeholder/60" />
        </div>
        <CircleMessageRowsSkeleton />
        {/* Composer */}
        <div className="shrink-0 px-4 pt-2 pb-4 sm:px-6 sm:pb-6">
          <div className="flex items-end gap-3">
            <div className="h-[52px] flex-1 rounded-3xl bg-placeholder/60" />
            <div className="size-11 shrink-0 rounded-full bg-placeholder" />
          </div>
        </div>
      </div>
      {/* Members panel (wide screens) */}
      <div className="hidden w-[308px] shrink-0 flex-col gap-3 border-l border-line p-4 xl:flex">
        <div className="h-5 w-24 rounded bg-placeholder" />
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-2.5">
            <div className="size-8 rounded-full bg-placeholder" />
            <div className="h-3.5 w-24 rounded bg-placeholder" />
          </div>
        ))}
      </div>
    </div>
  );
}
