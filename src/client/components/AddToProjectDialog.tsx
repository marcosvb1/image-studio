import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import { Spinner } from "@/client/components/ui/spinner";
import { errorMessage } from "@/client/lib/files";
import { addToProject, getProjects } from "@/serverFunctions/projects";

type ProjectSummary = Awaited<ReturnType<typeof getProjects>>[number];

/** Adds one of the member's images to a project they can see. */
export function AddToProjectDialog({
  assetId,
  onOpenChange,
}: {
  assetId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!assetId) return;
    setProjects(null);
    setError(null);
    getProjects().then(setProjects, (e) => setError(errorMessage(e)));
  }, [assetId]);

  return (
    <Dialog open={assetId !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add to project</DialogTitle>
        </DialogHeader>
        {projects === null && !error ? (
          <div className="flex justify-center py-6">
            <Spinner />
          </div>
        ) : projects?.length === 0 ? (
          <p className="text-muted-foreground">
            No projects yet.{" "}
            <Link to="/projects" className="text-primary hover:underline">
              Create one
            </Link>{" "}
            first.
          </p>
        ) : (
          <div className="grid gap-1">
            {projects?.map((project) => (
              <Button
                key={project.id}
                variant="ghost"
                className="justify-between"
                data-testid="project-option"
                pending={busy === project.id}
                onClick={async () => {
                  if (!assetId) return;
                  setBusy(project.id);
                  try {
                    await addToProject({
                      data: { projectId: project.id, assetIds: [assetId] },
                    });
                    toast.success(`Added to ${project.name}`);
                    onOpenChange(false);
                  } catch (e) {
                    setError(errorMessage(e));
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                <span className="truncate">{project.name}</span>
                <span className="text-xs text-muted-foreground">
                  {project.visibility === "team" ? "Team" : "Private"}
                </span>
              </Button>
            ))}
          </div>
        )}
        {error ? <p className="text-destructive">{error}</p> : null}
      </DialogContent>
    </Dialog>
  );
}
