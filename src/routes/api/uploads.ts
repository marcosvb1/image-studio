import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { createAsset } from "@/server/assets";
import {
  MAX_UPLOAD_BYTES,
  TOO_LARGE,
  UNSUPPORTED_TYPE,
  sniffImage,
  type ImageInfo,
} from "@/server/images";
import { rememberUser } from "@/server/users";

const MAX_FILES = 20;

// Images into the member's library: multipart, one or more `file` fields.
export const Route = createFileRoute("/api/uploads")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const user = await getEveryAppUser(request, env);
        if (!user)
          return Response.json({ error: "Sign in first." }, { status: 401 });
        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return Response.json(
            { error: "Send the images as a form." },
            { status: 400 },
          );
        }
        const files = form
          .getAll("file")
          .filter((f): f is File => typeof f !== "string");
        if (files.length === 0) {
          return Response.json({ error: "Choose an image." }, { status: 400 });
        }
        if (files.length > MAX_FILES) {
          return Response.json(
            { error: `Upload up to ${MAX_FILES} images at a time.` },
            { status: 400 },
          );
        }
        const checked: { file: File; bytes: Uint8Array; info: ImageInfo }[] =
          [];
        for (const file of files) {
          if (file.size > MAX_UPLOAD_BYTES) {
            return Response.json(
              { error: `${file.name}: ${TOO_LARGE}` },
              { status: 413 },
            );
          }
          const bytes = new Uint8Array(await file.arrayBuffer());
          const info = sniffImage(bytes);
          if (!info) {
            return Response.json(
              { error: `${file.name}: ${UNSUPPORTED_TYPE}` },
              { status: 415 },
            );
          }
          checked.push({ file, bytes, info });
        }
        await rememberUser(user);
        const created = [];
        for (const { file, bytes, info } of checked) {
          const asset = await createAsset(user.id, bytes, info, {
            name: file.name.slice(0, 200) || "image",
            source: "uploaded",
          });
          created.push(asset);
        }
        return Response.json({ assets: created }, { status: 201 });
      },
    },
  },
});
