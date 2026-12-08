import { createServerFn } from "@tanstack/react-start";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import * as assets from "@/server/assets";
import { memberMiddleware } from "./session";

export const getAssets = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => assets.listAssetsInput.parse(data ?? {}))
  .handler(({ data, context }) => assets.listAssets(context.user.id, data));

export const renameAsset = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => assets.renameAssetInput.parse(data))
  .handler(async ({ data, context }) => {
    const asset = await assets.renameAsset(context.user.id, data);
    if (!asset) throw new Error("Image not found.");
    return asset;
  });

export const deleteAsset = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => assets.assetIdInput.parse(data))
  .handler(async ({ data, context }) => {
    if (!(await assets.deleteAsset(context.user.id, data))) {
      throw new Error("Image not found.");
    }
    return { ok: true };
  });
