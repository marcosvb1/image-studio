import { env } from "cloudflare:workers";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { assets, generations } from "@/db/schema";
import { createAsset, getOwnAsset, readAssetFile } from "./assets";
import {
  RATIOS,
  RATIO_IDS,
  STYLES,
  STYLE_IDS,
  type StyleId,
} from "@/lib/studio";
import {
  IMAGE_TYPES,
  UNSUPPORTED_TYPE,
  sniffImage,
  toBase64,
  toBytes,
} from "./images";

export const MODELS = {
  fast: "@cf/bytedance/stable-diffusion-xl-lightning",
  quality: "@cf/stabilityai/stable-diffusion-xl-base-1.0",
} as const;

export const generateInput = z
  .object({
    prompt: z
      .string()
      .trim()
      .min(1, "Enter a prompt.")
      .max(2000, "Keep the prompt under 2000 characters."),
    model: z.enum(["auto", "fast", "quality"]),
    aspectRatio: z.enum(RATIO_IDS),
    style: z.enum(STYLE_IDS).nullable(),
    referenceAssetId: z.string().uuid().nullable(),
    strength: z.number().min(0.1).max(1).nullable(),
  })
  .strict();

export type Generation = typeof generations.$inferSelect;

/** The member's generations with their output asset, newest first. */
export async function listGenerations(userId: string) {
  return db
    .select({
      generation: generations,
      asset: { id: assets.id, width: assets.width, height: assets.height },
    })
    .from(generations)
    .leftJoin(
      assets,
      and(eq(assets.id, generations.assetId), eq(assets.userId, userId)),
    )
    .where(eq(generations.userId, userId))
    .orderBy(desc(generations.createdAt), desc(generations.id))
    .limit(100);
}

export class InputError extends Error {}

/** The prompt the model sees: the member's, then the style's words. */
export function fullPrompt(prompt: string, style: StyleId | null): string {
  return style ? `${prompt}, ${STYLES[style].suffix}` : prompt;
}

/** Runs one generation and records it, whether it worked or not. */
export async function generate(
  userId: string,
  input: z.infer<typeof generateInput>,
): Promise<Generation> {
  let reference: Uint8Array | null = null;
  if (input.referenceAssetId) {
    const asset = await getOwnAsset(userId, input.referenceAssetId);
    if (!asset)
      throw new InputError("That reference image isn't in your library.");
    if (!(IMAGE_TYPES as readonly string[]).includes(asset.contentType)) {
      throw new InputError(UNSUPPORTED_TYPE);
    }
    const file = await readAssetFile(asset);
    if (!file) throw new InputError("That reference image is missing.");
    reference = new Uint8Array(await file.arrayBuffer());
  }
  const strength = reference ? (input.strength ?? 0.6) : null;
  const [row] = await db
    .insert(generations)
    .values({
      id: crypto.randomUUID(),
      userId,
      prompt: input.prompt,
      model: input.model,
      aspectRatio: input.aspectRatio,
      style: input.style,
      referenceAssetId: reference ? input.referenceAssetId : null,
      strength,
    })
    .returning();
  const generation = row!;

  try {
    const [width, height] = RATIOS[input.aspectRatio];
    const model = input.model === "quality" ? MODELS.quality : MODELS.fast;
    const result = await env.AI.run(
      model as Parameters<typeof env.AI.run>[0],
      {
        prompt: fullPrompt(input.prompt, input.style),
        width,
        height,
        ...(reference ? { image_b64: toBase64(reference), strength } : {}),
      } as never,
    );
    const bytes = await toBytes(result);
    const info = sniffImage(bytes);
    if (!info) throw new Error("The model returned an unreadable image.");
    const asset = await createAsset(userId, bytes, info, {
      name: assetName(input.prompt),
      source: "generated",
      parentId: reference ? input.referenceAssetId : null,
    });
    const [done] = await db
      .update(generations)
      .set({ status: "succeeded", assetId: asset.id })
      .where(eq(generations.id, generation.id))
      .returning();
    return done!;
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message.slice(0, 300)
        : "The image couldn't be generated.";
    const [failed] = await db
      .update(generations)
      .set({ status: "failed", error: message })
      .where(eq(generations.id, generation.id))
      .returning();
    return failed!;
  }
}

function assetName(prompt: string): string {
  const words = prompt.replace(/\s+/g, " ").trim();
  return words.length > 60 ? `${words.slice(0, 59).trimEnd()}…` : words;
}
