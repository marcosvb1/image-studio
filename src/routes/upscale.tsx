import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Choice } from "@/client/components/Choice";
import { JobsWorkspace } from "@/client/components/JobsWorkspace";
import { PageHeader } from "@/client/components/PageHeader";
import { StudioShell } from "@/client/components/StudioShell";
import { Label } from "@/client/components/ui/label";
import { Slider } from "@/client/components/ui/slider";
import { preselected, preselectSearch } from "@/client/lib/preselect";
import { getJobs, startJobs } from "@/serverFunctions/studio";

export const Route = createFileRoute("/upscale")({
  validateSearch: preselectSearch,
  loaderDeps: ({ search }) => ({ assets: search.assets }),
  loader: async ({ deps }) => {
    const [data, initial] = await Promise.all([
      getJobs({ data: { kind: "upscale" } }),
      preselected(deps.assets),
    ]);
    return { data, initial };
  },
  head: () => ({ meta: [{ title: "Upscale · Image Studio" }] }),
  component: UpscalePage,
});

function UpscalePage() {
  const { data, initial } = Route.useLoaderData();
  const [model, setModel] = useState<"classic" | "creative">("classic");
  const [scale, setScale] = useState<"2" | "4">("2");
  const [creativity, setCreativity] = useState(4);
  const [resemblance, setResemblance] = useState(6);

  return (
    <StudioShell>
      <PageHeader title="Upscale" />
      <JobsWorkspace
        key={initial.map((a) => a.id).join(",")}
        data={data}
        initial={initial}
        runLabel="Upscale"
        emptyText="Upscaled images will appear here."
        onRun={(assetIds) =>
          startJobs({
            data: {
              kind: "upscale",
              assetIds,
              model,
              scale: scale === "4" ? 4 : 2,
              creativity,
              resemblance,
            },
          })
        }
        options={
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Model</Label>
                <Choice
                  label="Model"
                  testPrefix="model"
                  value={model}
                  onChange={setModel}
                  items={[
                    { value: "classic", label: "Classic" },
                    { value: "creative", label: "Creative" },
                  ]}
                />
                <p className="text-xs text-muted-foreground">
                  {model === "classic"
                    ? "Sharpens without changing the content."
                    : "Adds new detail as it enlarges."}
                </p>
              </div>
              <div className="space-y-2">
                <Label>Scale</Label>
                <Choice
                  label="Scale"
                  testPrefix="scale"
                  value={scale}
                  onChange={setScale}
                  items={[
                    { value: "2", label: "2x" },
                    { value: "4", label: "4x" },
                  ]}
                />
              </div>
            </div>
            {model === "creative" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Level
                  label="Creativity"
                  testId="creativity"
                  value={creativity}
                  onChange={setCreativity}
                />
                <Level
                  label="Resemblance"
                  testId="resemblance"
                  value={resemblance}
                  onChange={setResemblance}
                />
              </div>
            ) : null}
          </div>
        }
      />
    </StudioShell>
  );
}

function Level({
  label,
  testId,
  value,
  onChange,
}: {
  label: string;
  testId: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-sm">
        <Label>{label}</Label>
        <span className="text-muted-foreground">{value} / 10</span>
      </div>
      <Slider
        data-testid={testId}
        aria-label={label}
        min={0}
        max={10}
        step={1}
        value={value}
        onValueChange={(v) =>
          onChange(Array.isArray(v) ? v[0]! : (v as number))
        }
      />
    </div>
  );
}
