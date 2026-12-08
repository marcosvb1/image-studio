import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/client/components/PageHeader";
import { ProjectDialog } from "@/client/components/ProjectDialog";
import { StudioShell } from "@/client/components/StudioShell";
import { Thumb } from "@/client/components/Thumb";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/client/components/ui/empty";
import { createProject, getProjects } from "@/serverFunctions/projects";

export const Route = createFileRoute("/projects/")({
  loader: () => getProjects(),
  head: () => ({ meta: [{ title: "Projects · Image Studio" }] }),
  component: ProjectsPage,
});

function ProjectsPage() {
  const projects = Route.useLoaderData();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  return (
    <StudioShell>
      <PageHeader
        title="Projects"
        actions={
          <Button data-testid="new-project" onClick={() => setCreating(true)}>
            <Plus /> New project
          </Button>
        }
      />
      {projects.length === 0 ? (
        <Empty className="border border-dashed border-border">
          <EmptyHeader>
            <EmptyTitle>No projects yet</EmptyTitle>
            <EmptyDescription>
              Create one to group images for a piece of work.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {projects.map((project) => (
            <li key={project.id}>
              <Link
                to="/projects/$projectId"
                params={{ projectId: project.id }}
                data-testid="project"
                className="block space-y-3 rounded-xl border border-border bg-card p-3 transition-colors hover:bg-muted/50"
              >
                <div className="grid grid-cols-3 gap-1.5">
                  {[0, 1, 2].map((i) =>
                    project.coverIds[i] ? (
                      <Thumb
                        key={i}
                        id={project.coverIds[i]}
                        alt=""
                        className="aspect-square"
                      />
                    ) : (
                      <div
                        key={i}
                        className="aspect-square rounded-lg bg-muted"
                      />
                    ),
                  )}
                </div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{project.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {project.assetCount}{" "}
                      {project.assetCount === 1 ? "image" : "images"}
                      {project.mine
                        ? ""
                        : ` · ${project.ownerEmail ?? "a teammate"}`}
                    </p>
                  </div>
                  <Badge variant="secondary">
                    {project.visibility === "team" ? "Team" : "Private"}
                  </Badge>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ProjectDialog
        open={creating}
        onOpenChange={setCreating}
        title="New project"
        submitLabel="Create"
        initial={{ name: "", description: "", visibility: "private" }}
        onSubmit={async (fields) => {
          const project = await createProject({ data: fields });
          await navigate({
            to: "/projects/$projectId",
            params: { projectId: project.id },
          });
        }}
      />
    </StudioShell>
  );
}
