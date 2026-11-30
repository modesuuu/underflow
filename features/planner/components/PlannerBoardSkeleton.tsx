/**
 * Board-shaped skeleton for the Tasks pages: controls row + a
 * bordered board frame with a header row and member rows carrying
 * pill placeholders. Used by app/tasks/loading.tsx,
 * app/tasks/[boardId]/loading.tsx, and by TasksIndexRedirect
 * while the boards store is still loading (instead of blank).
 * The Who column matches the board's responsive widths (132px on
 * phones, 220px on desktop).
 */
export function PlannerBoardSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      {/* Board controls */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="h-8 w-20 rounded-full bg-placeholder" />
        <div className="h-8 w-36 rounded-full bg-placeholder" />
      </div>
      {/* Board frame */}
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        {/* Header row */}
        <div className="flex border-b border-line">
          <div className="flex w-[132px] shrink-0 items-center border-r border-line px-4 py-3 md:w-[220px]">
            <div className="h-3 w-10 rounded bg-placeholder" />
          </div>
          <div className="flex flex-1 items-center gap-2 px-3">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-3 w-10 shrink-0 rounded bg-placeholder/60" />
            ))}
          </div>
        </div>
        {/* Member rows */}
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            className="flex border-t border-line first:border-t-0"
          >
            <div className="flex w-[132px] shrink-0 items-center gap-2.5 border-r border-line px-4 py-3 md:w-[220px]">
              <div className="size-8 shrink-0 rounded-full bg-placeholder" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="h-3 w-3/4 rounded bg-placeholder" />
                <div className="h-2.5 w-1/2 rounded bg-placeholder/60" />
              </div>
            </div>
            <div className="relative min-w-0 flex-1">
              <div
                className="absolute top-1/2 h-11 -translate-y-1/2 rounded-full bg-placeholder/50"
                style={{ left: "6%", width: "24%" }}
              />
              {row !== 2 && (
                <div
                  className="absolute top-1/2 hidden h-11 -translate-y-1/2 rounded-full bg-placeholder/40 sm:block"
                  style={{ left: "38%", width: "18%" }}
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
