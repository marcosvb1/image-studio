import {
  createFileRoute,
  Link,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { Download, FolderMinus, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { ImagePickerDialog } from "@/client/components/ImagePickerDialog";
import { BackLink, PageHeader } from "@/client/components/PageHeader";
import { ProjectDialog } from "@/client/components/ProjectDialog";
import { StudioShell } from "@/client/components/StudioShell";
import { Thumb } from "@/client/components/Thumb";
import { Badge } from "@/client/components/ui/badge";
import { Button, buttonVariants } from "@/client/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/client/components/ui/empty";
import { dimensions, downloadUrl, errorMessage } from "@/client/lib/files";
import {
  addToProject,
  deleteProject,
  getProject,
  removeFromProject,
  updateProject,
} from "@/serverFunctions/projects";

export const Route = createFileRoute("/projects/$projectId")({
  loader: ({ params }) => getProject({ data: { id: params.projectId } }),
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.project.name ?? "Project"} · Image Studio` },
    ],
  }),
  component: ProjectPage,
});

function ProjectPage() {
  const data = Route.useLoaderData();
  const router = useRouter();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [adding, setAdding] = useState(false);

  if (!data) {
    return (
      <StudioShell>
        <PageHeader
          title="Project not found"
          backLink={<BackLink to="/projects">Projects</BackLink>}
        />
      </StudioShell>
    );
  }
  const { project, canManage, canAdd, assets } = data;

  return (
    <StudioShell>
      <PageHeader
        backLink={<BackLink to="/projects">Projects</BackLink>}
        title={project.name}
        description={
          <div className="space-y-1">
            {project.description ? <p>{project.description}</p> : null}
            <p className="flex items-center gap-2">
              <Badge variant="secondary">
                {project.visibility === "team" ? "Team" : "Private"}
              </Badge>
              {project.ownerEmail}
            </p>
          </div>
        }
        actions={
          <>
            {canAdd ? (
              <Button data-testid="add-assets" onClick={() => setAdding(true)}>
                <Plus /> Add images
              </Button>
            ) : null}
            {canManage ? (
              <>
                <Button
                  variant="outline"
                  data-testid="edit-project"
                  onClick={() => setEditing(true)}
                >
                  <Pencil /> Edit
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Delete project"
                  data-testid="delete-project"
                  onClick={() => setDeleting(true)}
                >
                  <Trash2 />
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {assets.length === 0 ? (
        <Empty className="border border-dashed border-border">
          <EmptyHeader>
            <EmptyTitle>No images in this project</EmptyTitle>
            <EmptyDescription>
              Add images from your{" "}
              <Link to="/library" className="text-primary hover:underline">
                library
              </Link>
              .
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {assets.map((asset) => (
            <li
              key={asset.id}
              data-testid="project-asset"
              className="space-y-2 rounded-xl border border-border bg-card p-2"
            >
              <Thumb
                id={asset.id}
                alt={asset.name}
                className="aspect-square"
                checker={asset.source === "cutout"}
              />
              <div className="min-w-0 px-1">
                <p className="truncate text-sm font-medium" title={asset.name}>
                  {asset.name}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[
                    dimensions(asset.width, asset.height),
                    asset.mine ? null : asset.ownerEmail,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flex gap-0.5">
                <a
                  href={downloadUrl(asset.id)}
                  download
                  aria-label="Download"
                  title="Download"
                  className={buttonVariants({
                    variant: "ghost",
                    size: "icon-sm",
                  })}
                >
                  <Download />
                </a>
                {asset.canRemove ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="ml-auto"
                    aria-label="Remove from project"
                    title="Remove from project"
                    data-testid="remove-from-project"
                    onClick={async () => {
                      try {
                        await removeFromProject({
                          data: { projectId: project.id, assetId: asset.id },
                        });
                        await router.invalidate();
                      } catch (err) {
                        toast.error(errorMessage(err));
                      }
                    }}
                  >
                    <FolderMinus />
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <ImagePickerDialog
        open={adding}
        onOpenChange={setAdding}
        title="Add images from your library"
        exclude={assets.map((a) => a.id)}
        onPick={async (picked) => {
          await addToProject({
            data: { projectId: project.id, assetIds: picked.map((a) => a.id) },
          });
          await router.invalidate();
        }}
      />
      <ProjectDialog
        open={editing}
        onOpenChange={setEditing}
        title="Edit project"
        submitLabel="Save"
        initial={{
          name: project.name,
          description: project.description,
          visibility: project.visibility,
        }}
        onSubmit={async (fields) => {
          await updateProject({ data: { id: project.id, ...fields } });
          await router.invalidate();
        }}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${project.name}?`}
        description="The images stay in their owners' libraries."
        confirmLabel="Delete project"
        onConfirm={async () => {
          try {
            await deleteProject({ data: { id: project.id } });
            await navigate({ to: "/projects" });
          } catch (err) {
            toast.error(errorMessage(err));
          }
        }}
      />
    </StudioShell>
  );
}
