import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { CollabGrid } from "@/features/collaborations/components/CollabGrid";
import {
  getPerson,
  getPersonAllProjects,
  getProfileStats,
} from "@/features/profile/api";
import { ProfileRail } from "@/features/profile/components/ProfileRail";

interface ProfileProjectsPageProps {
  params: Promise<{ userId: string }>;
}

export async function generateMetadata({
  params,
}: ProfileProjectsPageProps): Promise<Metadata> {
  const { userId } = await params;
  const person = await getPerson(userId);
  if (!person) return { title: "Projects" };
  return { title: `${person.name}'s projects` };
}

/** Toolbar + grid mirror of CollabGrid (the section this page suspends on). */
function ProjectsGridSkeleton() {
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <div className="size-[42px] rounded-sm bg-placeholder" />
          <div className="size-[42px] rounded-sm bg-placeholder" />
        </div>
        <div className="flex items-center gap-2">
          <div className="flex h-[42px] w-64 items-center gap-2 rounded-md border border-line bg-surface px-4">
            <div className="size-4 shrink-0 rounded-full bg-placeholder" />
            <div className="h-3 flex-1 rounded-sm bg-placeholder" />
          </div>
          <div className="h-[42px] w-24 rounded-md bg-placeholder" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className={`flex h-[235px] flex-col justify-between rounded-lg bg-bg p-5 ${
              i === 0 ? "sm:col-span-2" : ""
            }`}
          >
            <div className="h-3.5 w-12 rounded-sm bg-placeholder" />
            <div className="flex flex-col gap-2">
              <div className="h-7 w-4/5 rounded-sm bg-placeholder" />
              <div className="h-4 w-3/5 rounded-sm bg-placeholder" />
              <div className="h-3.5 w-24 rounded-sm bg-placeholder" />
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="size-7 rounded-full bg-placeholder" />
                <div className="size-7 -ml-3 rounded-full bg-placeholder" />
              </div>
              <div className="h-10 w-24 rounded-lg bg-placeholder" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

async function ProjectsBody({ userId }: { userId: string }) {
  const person = await getPerson(userId);
  if (!person) notFound();
  const projects = await getPersonAllProjects(person);
  return (
    <CollabGrid
      clientList={projects}
      gridClassName="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3"
    />
  );
}

export default async function ProfileProjectsPage({
  params,
}: ProfileProjectsPageProps) {
  const { userId } = await params;
  const person = await getPerson(userId);
  if (!person) notFound();
  const stats = await getProfileStats(person);

  return (
    <AppShell
      fill
      hideTopBar
      breadcrumbRoot={person.name}
      breadcrumbLeaf="Collaborations"
      backLabel={person.name}
      backHref={`/profile/${person.id}`}
    >
      <h1 className="sr-only">{`${person.name}'s projects`}</h1>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-6 sm:px-6 sm:py-8 lg:flex-row lg:overflow-visible">
        <ProfileRail person={person} stats={stats} activeTab="projects" />

        <div className="no-scrollbar min-w-0 flex-1 lg:min-h-0 lg:overflow-y-auto">
          <Suspense fallback={<ProjectsGridSkeleton />}>
            <ProjectsBody userId={userId} />
          </Suspense>
        </div>
      </div>
    </AppShell>
  );
}
