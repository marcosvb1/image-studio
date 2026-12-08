import { env } from "cloudflare:workers";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { assets, projectAssets, projects } from "@/db/schema";
import { EXTENSIONS, type ImageInfo } from "./images";

export type Asset = typeof assets.$inferSelect;
export type AssetSource = Asset["source"];
export const SOURCES = ["uploaded", "generated", "upscaled", "cutout"] as const;

export const listAssetsInput = z
  .object({
    source: z.enum(SOURCES).optional(),
    search: z.string().trim().max(200).optional(),
  })
  .strict();
export const renameAssetInput = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1, "Enter a name.").max(200),
  })
  .strict();
export const assetIdInput = z.object({ id: z.string().uuid() }).strict();

const fileKey = (asset: Pick<Asset, "id" | "userId">) =>
  `assets/${asset.userId}/${asset.id}`;

/** The member's own assets, newest first. */
export function listAssets(
  userId: string,
  { source, search }: z.infer<typeof listAssetsInput>,
): Promise<Asset[]> {
  const escaped = search?.replace(/[\\%_]/g, (c) => `\\${c}`);
  return db
    .select()
    .from(assets)
    .where(
      and(
        eq(assets.userId, userId),
        source ? eq(assets.source, source) : undefined,
        escaped
          ? sql`${assets.name} like ${`%${escaped}%`} escape '\\'`
          : undefined,
      ),
    )
    .orderBy(desc(assets.createdAt), desc(assets.id));
}

/** One of the member's own assets. */
export async function getOwnAsset(
  userId: string,
  id: string,
): Promise<Asset | null> {
  const [asset] = await db
    .select()
    .from(assets)
    .where(and(eq(assets.id, id), eq(assets.userId, userId)));
  return asset ?? null;
}

/** Assets of the member's own with these ids; others' ids are dropped. */
export function getOwnAssets(userId: string, ids: string[]): Promise<Asset[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return db
    .select()
    .from(assets)
    .where(and(eq(assets.userId, userId), inArray(assets.id, ids)));
}

/**
 * An asset the member may see: their own, or one in a project they can
 * view (a team project, or a project of their own).
 */
export async function getReadableAsset(
  userId: string,
  id: string,
): Promise<Asset | null> {
  const own = await getOwnAsset(userId, id);
  if (own) return own;
  const [shared] = await db
    .select({ asset: assets })
    .from(assets)
    .innerJoin(projectAssets, eq(projectAssets.assetId, assets.id))
    .innerJoin(projects, eq(projects.id, projectAssets.projectId))
    .where(
      and(
        eq(assets.id, id),
        or(eq(projects.visibility, "team"), eq(projects.userId, userId)),
      ),
    )
    .limit(1);
  return shared?.asset ?? null;
}

/** Stores the file in R2, then the asset's row. */
export async function createAsset(
  userId: string,
  bytes: Uint8Array,
  info: ImageInfo,
  meta: { name: string; source: AssetSource; parentId?: string | null },
): Promise<Asset> {
  const id = crypto.randomUUID();
  await env.files.put(fileKey({ id, userId }), bytes, {
    httpMetadata: { contentType: info.contentType },
  });
  const [asset] = await db
    .insert(assets)
    .values({
      id,
      userId,
      name: meta.name,
      contentType: info.contentType,
      size: bytes.byteLength,
      width: info.width,
      height: info.height,
      source: meta.source,
      parentId: meta.parentId ?? null,
    })
    .returning();
  return asset!;
}

export async function readAssetFile(asset: Asset) {
  return env.files.get(fileKey(asset));
}

export async function renameAsset(
  userId: string,
  { id, name }: z.infer<typeof renameAssetInput>,
): Promise<Asset | null> {
  const [asset] = await db
    .update(assets)
    .set({ name })
    .where(and(eq(assets.id, id), eq(assets.userId, userId)))
    .returning();
  return asset ?? null;
}

/** Deletes the member's asset and its file; assets made from it stay. */
export async function deleteAsset(
  userId: string,
  { id }: z.infer<typeof assetIdInput>,
): Promise<boolean> {
  const asset = await getOwnAsset(userId, id);
  if (!asset) return false;
  await db.batch([
    db.delete(projectAssets).where(eq(projectAssets.assetId, id)),
    db.delete(assets).where(and(eq(assets.id, id), eq(assets.userId, userId))),
  ]);
  await env.files.delete(fileKey(asset));
  return true;
}

/** A download name with the right extension. */
export function downloadName(asset: Asset): string {
  const ext =
    EXTENSIONS[asset.contentType as ImageInfo["contentType"]] ?? "img";
  const base = asset.name.replace(/\.(png|jpe?g|webp)$/i, "").trim() || "image";
  return `${base}.${ext}`;
}
