import { createFileRoute } from "@tanstack/react-router";
import { JobsWorkspace } from "@/client/components/JobsWorkspace";
import { PageHeader } from "@/client/components/PageHeader";
import { StudioShell } from "@/client/components/StudioShell";
import { preselected, preselectSearch } from "@/client/lib/preselect";
import { getJobs, startJobs } from "@/serverFunctions/studio";

export const Route = createFileRoute("/remove-background")({
  validateSearch: preselectSearch,
  loaderDeps: ({ search }) => ({ assets: search.assets }),
  loader: async ({ deps }) => {
    const [data, initial] = await Promise.all([
      getJobs({ data: { kind: "cutout" } }),
      preselected(deps.assets),
    ]);
    return { data, initial };
  },
  head: () => ({ meta: [{ title: "Remove background · Image Studio" }] }),
  component: RemoveBackgroundPage,
});

function RemoveBackgroundPage() {
  const { data, initial } = Route.useLoaderData();
  return (
    <StudioShell>
      <PageHeader title="Remove background" />
      <JobsWorkspace
        key={initial.map((a) => a.id).join(",")}
        data={data}
        initial={initial}
        checker
        runLabel="Remove background"
        emptyText="Cutouts will appear here."
        onRun={(assetIds) => startJobs({ data: { kind: "cutout", assetIds } })}
      />
    </StudioShell>
  );
}
