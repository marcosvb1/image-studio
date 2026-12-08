import { useRouter } from "@tanstack/react-router";
import { ArrowRight, Download, Library, Upload, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ImagePickerDialog } from "@/client/components/ImagePickerDialog";
import { Thumb } from "@/client/components/Thumb";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/client/components/ui/alert";
import { Badge } from "@/client/components/ui/badge";
import { Button, buttonVariants } from "@/client/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/client/components/ui/empty";
import {
  ACCEPT_ATTR,
  dimensions,
  downloadUrl,
  errorMessage,
  uploadFiles,
} from "@/client/lib/files";
import type { getJobs } from "@/serverFunctions/studio";

type JobsData = Awaited<ReturnType<typeof getJobs>>;
type Job = JobsData["jobs"][number];
export interface Picked {
  id: string;
  name: string;
}

const STATUS = {
  queued: { label: "Queued", variant: "secondary" },
  processing: { label: "Processing", variant: "secondary" },
  succeeded: { label: "Done", variant: "default" },
  failed: { label: "Failed", variant: "destructive" },
} as const;

/**
 * Shared by upscaling and background removal: choose images, set options,
 * run one job per image, and follow the jobs until they finish.
 */
export function JobsWorkspace({
  data,
  initial,
  options,
  runLabel,
  onRun,
  checker = false,
  emptyText,
}: {
  data: JobsData;
  initial: Picked[];
  options?: ReactNode;
  runLabel: string;
  onRun: (assetIds: string[]) => Promise<unknown>;
  checker?: boolean;
  emptyText: string;
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<Picked[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);

  const active = data.jobs.some(
    (j) => j.status === "queued" || j.status === "processing",
  );
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void router.invalidate(), 1500);
    return () => clearInterval(timer);
  }, [active, router]);

  const add = (assets: Picked[]) =>
    setSelected((current) => [
      ...current,
      ...assets.filter((a) => !current.some((c) => c.id === a.id)),
    ]);

  return (
    <>
      {!data.ready ? (
        <Alert data-testid="service-off">
          <AlertTitle>The image service isn't set up</AlertTitle>
          <AlertDescription>
            An admin needs to add a Replicate API token in the Gateway.
          </AlertDescription>
        </Alert>
      ) : null}

      <section className="space-y-4 rounded-xl border border-border bg-card p-4 md:p-5">
        <div className="space-y-2">
          {selected.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {selected.map((asset) => (
                <li
                  key={asset.id}
                  data-testid="selected-image"
                  className="relative"
                >
                  <Thumb
                    id={asset.id}
                    alt={asset.name}
                    className="size-20"
                    checker={checker}
                  />
                  <Button
                    variant="secondary"
                    size="icon-xs"
                    className="absolute top-1 right-1"
                    aria-label={`Remove ${asset.name}`}
                    onClick={() =>
                      setSelected((c) => c.filter((x) => x.id !== asset.id))
                    }
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap gap-2">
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
                  add(await uploadFiles(files));
                } catch (err) {
                  setError(errorMessage(err));
                } finally {
                  setUploading(false);
                }
              }}
            />
            <Button
              variant="outline"
              size="sm"
              pending={uploading}
              onClick={() => fileInput.current?.click()}
            >
              <Upload /> Upload
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPicking(true)}
            >
              <Library /> From library
            </Button>
          </div>
        </div>

        {options}

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <Button
          data-testid="run"
          disabled={!data.ready || selected.length === 0}
          pending={busy}
          onClick={async () => {
            setError(null);
            setBusy(true);
            try {
              await onRun(selected.map((s) => s.id));
              setSelected([]);
              await router.invalidate();
            } catch (err) {
              setError(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          {selected.length > 1 ? `${runLabel} (${selected.length})` : runLabel}
        </Button>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Jobs</h2>
        {data.jobs.length === 0 ? (
          <Empty className="border border-dashed border-border">
            <EmptyHeader>
              <EmptyTitle>No jobs yet</EmptyTitle>
              <EmptyDescription>{emptyText}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="space-y-3">
            {data.jobs.map((job) => (
              <JobItem key={job.id} job={job} checker={checker} />
            ))}
          </ul>
        )}
      </section>

      <ImagePickerDialog
        open={picking}
        onOpenChange={setPicking}
        title="Choose images"
        exclude={selected.map((s) => s.id)}
        onPick={(assets) => add(assets)}
      />
    </>
  );
}

function JobItem({ job, checker }: { job: Job; checker: boolean }) {
  const status = STATUS[job.status];
  const settings =
    job.kind === "upscale"
      ? [
          job.model === "creative" ? "Creative" : "Classic",
          `${job.scale}x`,
          job.model === "creative"
            ? `Creativity ${job.creativity} · Resemblance ${job.resemblance}`
            : null,
        ].filter(Boolean)
      : [];
  const size = job.result
    ? dimensions(job.result.width, job.result.height)
    : null;
  return (
    <li
      data-testid="job"
      data-status={job.status}
      className="space-y-3 rounded-xl border border-border bg-card p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-sm">
          <span className="font-medium">
            {job.source?.name ?? "Deleted image"}
          </span>
          {settings.length ? (
            <span className="text-muted-foreground">
              {" "}
              · {settings.join(" · ")}
            </span>
          ) : null}
        </div>
        <Badge variant={status.variant}>{status.label}</Badge>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {job.source ? (
          <Thumb
            id={job.source.id}
            alt={job.source.name}
            testId="job-source"
            className="aspect-square"
            checker={checker}
          />
        ) : (
          <div className="aspect-square rounded-lg bg-muted" />
        )}
        <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
        {job.result ? (
          <Thumb
            id={job.result.id}
            alt={job.result.name}
            testId="job-result"
            className="aspect-square"
            checker={checker}
          />
        ) : (
          <div className="flex aspect-square items-center justify-center rounded-lg bg-muted p-2 text-center text-sm text-muted-foreground">
            {job.status === "failed" ? job.error : status.label}
          </div>
        )}
      </div>
      {job.result ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-muted-foreground">{size}</span>
          <a
            href={downloadUrl(job.result.id)}
            download
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Download /> Download
          </a>
        </div>
      ) : null}
    </li>
  );
}
