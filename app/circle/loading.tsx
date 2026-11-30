import { AppShell } from "@/components/layout/AppShell";
import { CircleWorkspaceSkeleton } from "@/features/circle/components/CircleWorkspaceSkeleton";

export default function CircleLoading() {
  return (
    <AppShell
      fill
      breadcrumbRoot="Dashboard / Circle"
      breadcrumbLeaf="Circle"
      variant="detail"
    >
      <CircleWorkspaceSkeleton />
    </AppShell>
  );
}
