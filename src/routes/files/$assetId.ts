import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { downloadName, getReadableAsset, readAssetFile } from "@/server/assets";

// An image the member may see: their own, or one in a project they can view.
export const Route = createFileRoute("/files/$assetId")({
  server: {
    handlers: {
      GET: async ({
        request,
        params,
      }: {
        request: Request;
        params: { assetId: string };
      }) => {
        const user = await getEveryAppUser(request, env);
        if (!user) return new Response("Not found", { status: 404 });
        const asset = /^[0-9a-f-]{36}$/i.test(params.assetId)
          ? await getReadableAsset(user.id, params.assetId)
          : null;
        const file = asset ? await readAssetFile(asset) : null;
        if (!asset || !file) return new Response("Not found", { status: 404 });
        const headers = new Headers({
          "content-type": asset.contentType,
          "content-length": String(file.size),
          "cache-control": "private, max-age=3600",
          "x-content-type-options": "nosniff",
        });
        if (new URL(request.url).searchParams.has("download")) {
          const name = downloadName(asset);
          headers.set(
            "content-disposition",
            `attachment; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
          );
        }
        return new Response(file.body, { headers });
      },
    },
  },
});
