import { useEffect, useState } from "react";
import { cn } from "cn";
import { Thumb } from "@/client/components/Thumb";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import { Spinner } from "@/client/components/ui/spinner";
import { errorMessage } from "@/client/lib/files";
import { getAssets } from "@/serverFunctions/assets";

type LibraryAsset = Awaited<ReturnType<typeof getAssets>>[number];

/** Picks images from the member's own library. */
export function ImagePickerDialog({
  open,
  onOpenChange,
  title,
  single = false,
  exclude = [],
  confirmLabel = "Add",
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  single?: boolean;
  exclude?: string[];
  confirmLabel?: string;
  onPick: (assets: LibraryAsset[]) => Promise<void> | void;
}) {
  const [assets, setAssets] = useState<LibraryAsset[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPicked([]);
    setError(null);
    setAssets(null);
    getAssets({ data: {} }).then(setAssets, (e) => setError(errorMessage(e)));
  }, [open]);

  const shown = assets?.filter((a) => !exclude.includes(a.id)) ?? [];
  const toggle = (id: string) =>
    setPicked((current) =>
      single
        ? [id]
        : current.includes(id)
          ? current.filter((x) => x !== id)
          : [...current, id],
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {assets === null && !error ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : shown.length === 0 && !error ? (
          <p className="py-6 text-center text-muted-foreground">
            No images in your library yet.
          </p>
        ) : (
          <div className="grid max-h-[60vh] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
            {shown.map((asset) => {
              const on = picked.includes(asset.id);
              return (
                <button
                  key={asset.id}
                  type="button"
                  data-testid={`pick-${asset.id}`}
                  aria-pressed={on}
                  title={asset.name}
                  onClick={() => toggle(asset.id)}
                  className={cn(
                    "rounded-lg p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    on ? "ring-2 ring-primary" : "",
                  )}
                >
                  <Thumb
                    id={asset.id}
                    alt={asset.name}
                    className="aspect-square"
                  />
                  <span className="mt-1 block truncate text-xs text-muted-foreground">
                    {asset.name}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {error ? <p className="text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            data-testid="pick-done"
            disabled={picked.length === 0}
            pending={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onPick(
                  picked
                    .map((id) => assets?.find((a) => a.id === id))
                    .filter((a): a is LibraryAsset => Boolean(a)),
                );
                onOpenChange(false);
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
