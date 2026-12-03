import { AppShell } from "@/components/layout/AppShell";
import { PlannerBoardSkeleton } from "@/features/planner/components/PlannerBoardSkeleton";

export default function BoardLoading() {
  return (
    <AppShell breadcrumbRoot="Dashboard" breadcrumbLeaf="Tasks">
      <div className="page-enter px-4 py-6 sm:px-6 sm:py-8">
        <PlannerBoardSkeleton />
      </div>
    </AppShell>
  );
}
