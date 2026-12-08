import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import {
  Download,
  FolderPlus,
  ImageUp,
  Library,
  Repeat,
  Scissors,
  Upload,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { AddToProjectDialog } from "@/client/components/AddToProjectDialog";
import { Choice } from "@/client/components/Choice";
import { ImagePickerDialog } from "@/client/components/ImagePickerDialog";
import { PageHeader } from "@/client/components/PageHeader";
import { StudioShell } from "@/client/components/StudioShell";
import { Thumb } from "@/client/components/Thumb";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Badge } from "@/client/components/ui/badge";
import { Button, buttonVariants } from "@/client/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/client/components/ui/empty";
import { Label } from "@/client/components/ui/label";
import { Slider } from "@/client/components/ui/slider";
import { Textarea } from "@/client/components/ui/textarea";
import {
  ACCEPT_ATTR,
  downloadUrl,
  errorMessage,
  rejectReason,
  uploadFiles,
} from "@/client/lib/files";
import {
  MODEL_LABELS,
  RATIO_IDS,
  STYLES,
  STYLE_IDS,
  type ModelChoice,
  type Ratio,
  type StyleId,
} from "@/lib/studio";
import { generateImage, getGenerations } from "@/serverFunctions/studio";

export const Route = createFileRoute("/")({
  loader: () => getGenerations(),
  head: () => ({ meta: [{ title: "Generate · Image Studio" }] }),
  component: GeneratePage,
});

type Row = Awaited<ReturnType<typeof getGenerations>>[number];
const MAX_PROMPT = 2000;

function GeneratePage() {
  const history = Route.useLoaderData();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState<ModelChoice>("auto");
  const [ratio, setRatio] = useState<Ratio>("1:1");
  const [style, setStyle] = useState<StyleId | "none">("none");
  const [reference, setReference] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [strength, setStrength] = useState(0.6);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [picking, setPicking] = useState(false);
  const [projectFor, setProjectFor] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (!prompt.trim()) return setError("Enter a prompt.");
    setBusy(true);
    try {
      const result = await generateImage({
        data: {
          prompt,
          model,
          aspectRatio: ratio,
          style: style === "none" ? null : style,
          referenceAssetId: reference?.id ?? null,
          strength: reference ? strength : null,
        },
      });
      if (result.status === "failed")
        setError(result.error ?? "The image couldn't be generated.");
      await router.invalidate();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function uploadReference(files: File[]) {
    setError(null);
    const reason = rejectReason(files);
    if (reason) return setError(reason);
    setUploading(true);
    try {
      const [asset] = await uploadFiles(files.slice(0, 1));
      if (asset) setReference({ id: asset.id, name: asset.name });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  function reuse(row: Row) {
    const g = row.generation;
    setPrompt(g.prompt);
    setModel(g.model);
    setRatio(g.aspectRatio as Ratio);
    setStyle((g.style as StyleId | null) ?? "none");
    document.getElementById("prompt")?.focus();
  }

  return (
    <StudioShell>
      <PageHeader title="Generate" />

      <form
        className="space-y-5 rounded-xl border border-border bg-card p-4 md:p-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="prompt">Prompt</Label>
          <Textarea
            id="prompt"
            data-testid="prompt"
            value={prompt}
            maxLength={MAX_PROMPT}
            rows={3}
            placeholder="Describe the image"
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
            }}
          />
          {prompt.length > MAX_PROMPT - 200 ? (
            <p className="text-xs text-muted-foreground">
              {prompt.length} / {MAX_PROMPT}
            </p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Model</Label>
            <Choice
              label="Model"
              testPrefix="model"
              value={model}
              onChange={setModel}
              items={(Object.keys(MODEL_LABELS) as ModelChoice[]).map((m) => ({
                value: m,
                label: MODEL_LABELS[m],
              }))}
            />
          </div>
          <div className="space-y-2">
            <Label>Aspect ratio</Label>
            <Choice
              label="Aspect ratio"
              testPrefix="ratio"
              value={ratio}
              onChange={setRatio}
              items={RATIO_IDS.map((r) => ({ value: r, label: r }))}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Style</Label>
          <Choice
            label="Style"
            testPrefix="style"
            value={style}
            onChange={setStyle}
            items={[
              { value: "none" as const, label: "None" },
              ...STYLE_IDS.map((s) => ({ value: s, label: STYLES[s].label })),
            ]}
          />
        </div>

        <div className="space-y-2">
          <Label>Reference image</Label>
          {reference ? (
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-3">
                <Thumb
                  id={reference.id}
                  alt={reference.name}
                  className="size-14"
                />
                <span className="max-w-48 truncate text-sm">
                  {reference.name}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove reference image"
                  onClick={() => setReference(null)}
                >
                  <X />
                </Button>
              </div>
              <div className="min-w-48 flex-1 space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Strength</span>
                  <span className="text-muted-foreground">
                    {Math.round(strength * 100)}%
                  </span>
                </div>
                <Slider
                  data-testid="strength"
                  aria-label="Strength"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={strength}
                  onValueChange={(v) =>
                    setStrength(Array.isArray(v) ? v[0]! : (v as number))
                  }
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInput}
                type="file"
                accept={ACCEPT_ATTR}
                hidden
                data-testid="reference-file"
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = "";
                  void uploadReference(files);
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                pending={uploading}
                onClick={() => fileInput.current?.click()}
              >
                <Upload /> Upload
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="reference-library"
                onClick={() => setPicking(true)}
              >
                <Library /> From library
              </Button>
            </div>
          )}
        </div>

        {error ? (
          <Alert variant="destructive" data-testid="form-error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <Button type="submit" data-testid="generate" pending={busy}>
          {busy ? "Generating…" : "Generate"}
        </Button>
      </form>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">History</h2>
        {history.length === 0 ? (
          <Empty className="border border-dashed border-border">
            <EmptyHeader>
              <EmptyTitle>No images yet</EmptyTitle>
              <EmptyDescription>
                Your generations will appear here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="space-y-3">
            {history.map((row) => (
              <HistoryItem
                key={row.generation.id}
                row={row}
                onReuse={() => reuse(row)}
                onAddToProject={(id) => setProjectFor(id)}
              />
            ))}
          </ul>
        )}
      </section>

      <ImagePickerDialog
        open={picking}
        onOpenChange={setPicking}
        title="Choose a reference image"
        single
        confirmLabel="Use image"
        onPick={([asset]) => {
          if (asset) setReference({ id: asset.id, name: asset.name });
        }}
      />
      <AddToProjectDialog
        assetId={projectFor}
        onOpenChange={(open) => !open && setProjectFor(null)}
      />
    </StudioShell>
  );
}

function HistoryItem({
  row: { generation: g, asset },
  onReuse,
  onAddToProject,
}: {
  row: Row;
  onReuse: () => void;
  onAddToProject: (assetId: string) => void;
}) {
  const settings = [
    MODEL_LABELS[g.model],
    g.aspectRatio,
    g.style ? STYLES[g.style as StyleId]?.label : null,
    g.referenceAssetId && g.strength
      ? `Reference ${Math.round(g.strength * 100)}%`
      : null,
  ].filter(Boolean);
  return (
    <li
      data-testid="generation"
      data-status={g.status}
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-3 sm:flex-row"
    >
      {asset ? (
        <Thumb
          id={asset.id}
          alt={g.prompt}
          testId="generation-image"
          className="aspect-square w-full shrink-0 sm:w-40"
        />
      ) : (
        <div className="flex aspect-square w-full shrink-0 items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground sm:w-40">
          {g.status === "pending"
            ? "Generating…"
            : g.status === "failed"
              ? "Failed"
              : "Deleted"}
        </div>
      )}
      <div className="min-w-0 flex-1 space-y-2">
        <p className="line-clamp-3 text-sm">{g.prompt}</p>
        <p className="text-xs text-muted-foreground">
          {settings.join(" · ")} · {new Date(g.createdAt).toLocaleString()}
        </p>
        {g.status === "failed" ? (
          <p className="text-sm text-destructive">
            <Badge variant="destructive" className="mr-2">
              Failed
            </Badge>
            {g.error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-1.5 pt-1">
          <Button variant="outline" size="sm" onClick={onReuse}>
            <Repeat /> Reuse prompt
          </Button>
          {asset ? (
            <>
              <a
                href={downloadUrl(asset.id)}
                download
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Download /> Download
              </a>
              <Link
                to="/upscale"
                search={{ assets: asset.id }}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <ImageUp /> Upscale
              </Link>
              <Link
                to="/remove-background"
                search={{ assets: asset.id }}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Scissors /> Remove background
              </Link>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onAddToProject(asset.id)}
              >
                <FolderPlus /> Add to project
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </li>
  );
}
