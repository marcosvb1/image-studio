import { createFileRoute, useRouter } from "@tanstack/react-router";
import {
  Download,
  FolderPlus,
  Pencil,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AddToProjectDialog } from "@/client/components/AddToProjectDialog";
import { Choice } from "@/client/components/Choice";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { PageHeader } from "@/client/components/PageHeader";
import { StudioShell } from "@/client/components/StudioShell";
import { Thumb } from "@/client/components/Thumb";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button, buttonVariants } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/client/components/ui/empty";
import { Input } from "@/client/components/ui/input";
import {
  ACCEPT_ATTR,
  dimensions,
  downloadUrl,
  errorMessage,
  formatSize,
  uploadFiles,
} from "@/client/lib/files";
import { SOURCE_LABELS } from "@/lib/studio";
import { deleteAsset, getAssets, renameAsset } from "@/serverFunctions/assets";

type Source = keyof typeof SOURCE_LABELS;
type Asset = Awaited<ReturnType<typeof getAssets>>[number];

export const Route = createFileRoute("/library")({
  loader: () => getAssets({ data: {} }),
  head: () => ({ meta: [{ title: "Library · Image Studio" }] }),
  component: LibraryPage,
});

function LibraryPage() {
  const assets = Route.useLoaderData();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<Source | "all">("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [renaming, setRenaming] = useState<Asset | null>(null);
  const [deleting, setDeleting] = useState<Asset | null>(null);
  const [projectFor, setProjectFor] = useState<string | null>(null);

  const query = search.trim().toLowerCase();
  const shown = assets.filter(
    (a) =>
      (source === "all" || a.source === source) &&
      (!query || a.name.toLowerCase().includes(query)),
  );

  return (
    <StudioShell>
      <PageHeader
        title="Library"
        actions={
          <>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              accept={ACCEPT_ATTR}
              data-testid="upload-files"
              onChange={async (e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                setError(null);
                setUploading(true);
                try {
                  await uploadFiles(files);
                  await router.invalidate();
                } catch (err) {
                  setError(errorMessage(err));
                } finally {
                  setUploading(false);
                }
              }}
            />
            <Button
              pending={uploading}
              onClick={() => fileInput.current?.click()}
            >
              <Upload /> Upload
            </Button>
          </>
        }
      />

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Choice
          label="Source"
          testPrefix="filter"
          value={source}
          onChange={setSource}
          items={[
            { value: "all" as const, label: "All" },
            ...(Object.keys(SOURCE_LABELS) as Source[]).map((s) => ({
              value: s,
              label: SOURCE_LABELS[s],
            })),
          ]}
        />
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            data-testid="search"
            aria-label="Search by name"
            placeholder="Search by name"
            className="bg-card pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {shown.length === 0 ? (
        <Empty className="border border-dashed border-border">
          <EmptyHeader>
            <EmptyTitle>
              {assets.length === 0
                ? "Your library is empty"
                : "No matching images"}
            </EmptyTitle>
            {assets.length === 0 ? (
              <EmptyDescription>
                Upload images or generate some and they will appear here.
              </EmptyDescription>
            ) : null}
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shown.map((asset) => (
            <li
              key={asset.id}
              data-testid="asset"
              data-source={asset.source}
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
                    SOURCE_LABELS[asset.source],
                    dimensions(asset.width, asset.height),
                    formatSize(asset.size),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flex gap-0.5">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Rename"
                  title="Rename"
                  data-testid="rename"
                  onClick={() => setRenaming(asset)}
                >
                  <Pencil />
                </Button>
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
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Add to project"
                  title="Add to project"
                  onClick={() => setProjectFor(asset.id)}
                >
                  <FolderPlus />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Delete"
                  title="Delete"
                  data-testid="delete"
                  className="ml-auto"
                  onClick={() => setDeleting(asset)}
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <RenameDialog
        asset={renaming}
        onClose={() => setRenaming(null)}
        onSaved={() => router.invalidate()}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "image"}?`}
        description="The file is removed from every project it's in. Images made from it stay."
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await deleteAsset({ data: { id: deleting.id } });
            await router.invalidate();
          } catch (err) {
            toast.error(errorMessage(err));
          }
        }}
      />
      <AddToProjectDialog
        assetId={projectFor}
        onOpenChange={(open) => !open && setProjectFor(null)}
      />
    </StudioShell>
  );
}

function RenameDialog({
  asset,
  onClose,
  onSaved,
}: {
  asset: Asset | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  if (asset && asset.id !== lastId) {
    setLastId(asset.id);
    setName(asset.name);
    setError(null);
  }
  return (
    <Dialog open={asset !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!asset) return;
            setBusy(true);
            setError(null);
            try {
              await renameAsset({ data: { id: asset.id, name } });
              await onSaved();
              onClose();
              setLastId(null);
            } catch (err) {
              setError(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Rename image</DialogTitle>
          </DialogHeader>
          <Input
            data-testid="rename-input"
            aria-label="Name"
            value={name}
            maxLength={200}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" data-testid="rename-save" pending={busy}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
