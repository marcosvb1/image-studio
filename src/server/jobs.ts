import { env } from "cloudflare:workers";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { assets, jobs } from "@/db/schema";
import { createAsset, getOwnAssets, readAssetFile } from "./assets";
import { sniffImage } from "./images";
import { processImage, type ProcessingRequest } from "./processing";

export type Job = typeof jobs.$inferSelect;

const assetIds = z
  .array(z.string().uuid())
  .min(1, "Choose at least one image.")
  .max(20);
export const startJobsInput = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("upscale"),
      assetIds,
      model: z.enum(["classic", "creative"]),
      scale: z.union([z.literal(2), z.literal(4)]),
      creativity: z.number().int().min(0).max(10),
      resemblance: z.number().int().min(0).max(10),
    })
    .strict(),
  z.object({ kind: z.literal("cutout"), assetIds }).strict(),
]);
export const listJobsInput = z
  .object({ kind: z.enum(["upscale", "cutout"]) })
  .strict();

export interface JobMessage {
  jobId: string;
}

/** The member's jobs of one kind with their source and result, newest first. */
export async function listJobs(userId: string, kind: Job["kind"]) {
  const rows = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.userId, userId), eq(jobs.kind, kind)))
    .orderBy(desc(jobs.createdAt), desc(jobs.id))
    .limit(50);
  const ids = [
    ...new Set(
      rows
        .flatMap((j) => [j.sourceAssetId, j.resultAssetId ?? ""])
        .filter(Boolean),
    ),
  ];
  const found = ids.length
    ? await db
        .select({
          id: assets.id,
          name: assets.name,
          width: assets.width,
          height: assets.height,
        })
        .from(assets)
        .where(and(eq(assets.userId, userId), inArray(assets.id, ids)))
    : [];
  const byId = new Map(found.map((a) => [a.id, a]));
  return rows.map((job) => ({
    ...job,
    source: byId.get(job.sourceAssetId) ?? null,
    result: job.resultAssetId ? (byId.get(job.resultAssetId) ?? null) : null,
  }));
}

/** One queued job per image of the member's own. */
export async function startJobs(
  userId: string,
  input: z.infer<typeof startJobsInput>,
): Promise<number> {
  const sources = await getOwnAssets(userId, input.assetIds);
  if (sources.length !== new Set(input.assetIds).size) {
    throw new Error("Choose images from your library.");
  }
  const rows = sources.map((source) => ({
    id: crypto.randomUUID(),
    userId,
    kind: input.kind,
    sourceAssetId: source.id,
    ...(input.kind === "upscale"
      ? {
          model: input.model,
          scale: input.scale,
          creativity: input.model === "creative" ? input.creativity : null,
          resemblance: input.model === "creative" ? input.resemblance : null,
        }
      : {}),
  }));
  await db.insert(jobs).values(rows);
  await env.JOBS.sendBatch(
    rows.map((row) => ({ body: { jobId: row.id } satisfies JobMessage })),
  );
  return rows.length;
}

/** Background work: runs one job and records its outcome. */
export async function runJob({ jobId }: JobMessage): Promise<void> {
  const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
  if (!job || job.status === "succeeded" || job.status === "failed") return;
  await db.update(jobs).set({ status: "processing" }).where(eq(jobs.id, jobId));
  try {
    const [source] = await getOwnAssets(job.userId, [job.sourceAssetId]);
    const file = source ? await readAssetFile(source) : null;
    if (!source || !file) throw new Error("The source image was deleted.");
    const request: ProcessingRequest =
      job.kind === "cutout"
        ? { kind: "cutout" }
        : job.model === "creative"
          ? {
              kind: "upscale",
              model: "creative",
              scale: job.scale ?? 2,
              creativity: job.creativity ?? 5,
              resemblance: job.resemblance ?? 5,
            }
          : { kind: "upscale", model: "classic", scale: job.scale ?? 2 };
    const bytes = await processImage(
      {
        bytes: new Uint8Array(await file.arrayBuffer()),
        contentType: source.contentType,
        name: source.name,
      },
      request,
    );
    const info = sniffImage(bytes);
    if (!info)
      throw new Error("The image service returned an unreadable image.");
    const base = source.name.replace(/\.(png|jpe?g|webp)$/i, "");
    const result = await createAsset(job.userId, bytes, info, {
      name:
        job.kind === "cutout" ? `${base} (cutout)` : `${base} (${job.scale}x)`,
      source: job.kind === "cutout" ? "cutout" : "upscaled",
      parentId: source.id,
    });
    await db
      .update(jobs)
      .set({ status: "succeeded", resultAssetId: result.id, error: null })
      .where(eq(jobs.id, jobId));
  } catch (error) {
    await db
      .update(jobs)
      .set({
        status: "failed",
        error:
          error instanceof Error && error.message
            ? error.message.slice(0, 300)
            : "Processing failed.",
      })
      .where(eq(jobs.id, jobId));
  }
}
