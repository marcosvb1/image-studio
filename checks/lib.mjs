// Shared helpers for the checks: small real PNG images and local stand-ins
// for the two third-party services (Workers AI and the image-processing
// provider reached through the Gateway). They never reach the network.
import { deflateSync } from "node:zlib";

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A PNG with a soft two-colour gradient, optionally with transparent edges. */
export function makePng(
  width,
  height,
  { from = [32, 64, 160], to = [240, 150, 60], alpha = false } = {},
) {
  const channels = alpha ? 4 : 3;
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * channels);
    for (let x = 0; x < width; x++) {
      const t = (x / width + y / height) / 2;
      const o = 1 + x * channels;
      for (let i = 0; i < 3; i++)
        row[o + i] = Math.round(from[i] + (to[i] - from[i]) * t);
      if (alpha) {
        const dx = (x - width / 2) / (width / 2),
          dy = (y - height / 2) / (height / 2);
        row[o + 3] = dx * dx + dy * dy < 0.6 ? 255 : 0;
      }
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = alpha ? 6 : 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const GENERATED = { width: 336, height: 192 };

/**
 * Miniflare bindings and Workers for the checks.
 * `imageService: true` answers the Gateway's image-processing calls as a
 * configured provider would; false leaves the runtime's own stand-in, which
 * refuses them as an unconfigured Gateway does.
 */
export function services({ imageService }) {
  const generated = makePng(GENERATED.width, GENERATED.height).toString(
    "base64",
  );
  const x2 = makePng(GENERATED.width * 2, GENERATED.height * 2, {
    from: [20, 90, 120],
    to: [250, 200, 120],
  }).toString("base64");
  const x4 = makePng(GENERATED.width * 4, GENERATED.height * 4, {
    from: [20, 90, 120],
    to: [250, 200, 120],
  }).toString("base64");
  const cutout = makePng(GENERATED.width, GENERATED.height, {
    alpha: true,
  }).toString("base64");
  const workers = [
    {
      config: {
        name: "local-ai",
        compatibilityDate: "2025-01-01",
        manifest: {
          mainModule: "ai.mjs",
          modules: {
            "ai.mjs": {
              type: "esm",
              contents: `import { WorkerEntrypoint } from "cloudflare:workers";
const image = Uint8Array.from(atob(${JSON.stringify(generated)}), (c) => c.charCodeAt(0));
export default class extends WorkerEntrypoint {
  async run(model, inputs) {
    if (typeof inputs?.prompt !== "string" || !inputs.prompt) throw new Error("prompt required");
    return image;
  }
}`,
            },
          },
        },
      },
    },
  ];
  const bindings = { AI: { type: "worker", worker: "local-ai" } };
  if (imageService) {
    workers.push({
      config: {
        name: "local-gateway",
        compatibilityDate: "2025-01-01",
        manifest: {
          mainModule: "gateway.mjs",
          modules: {
            "gateway.mjs": {
              type: "esm",
              contents: `const out = { x2: ${JSON.stringify(x2)}, x4: ${JSON.stringify(x4)}, cutout: ${JSON.stringify(cutout)} };
export default { async fetch(request) {
  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname === "/api/integrations/replicate")
    return Response.json({ requested: true, configured: true, ready: true });
  if (!url.pathname.startsWith("/api/integrations/replicate/api.replicate.com/"))
    return Response.json({ code: "integration_not_configured", message: "Not set up." }, { status: 503, headers: { "x-everyapp-error": "integration_not_configured" } });
  const path = url.pathname.slice("/api/integrations/replicate/api.replicate.com".length);
  if (path === "/v1/files" && request.method === "POST") {
    const form = await request.formData();
    const file = form.get("content");
    if (!file || typeof file === "string" || file.size === 0) return Response.json({ detail: "no file" }, { status: 400 });
    return Response.json({ id: "f1", urls: { get: "https://api.replicate.com/v1/files/f1" } }, { status: 201 });
  }
  if (request.method === "POST" && path.endsWith("/predictions")) {
    const body = await request.json();
    const input = body.input ?? {};
    if (typeof input.image !== "string" || !input.image) return Response.json({ detail: "image required" }, { status: 422 });
    const which = String(body.version ?? path).includes("background") ? "cutout"
      : Number(input.scale ?? input.scale_factor) === 4 ? "x4" : "x2";
    return Response.json({ id: "p-" + which, status: "succeeded", output: "data:image/png;base64," + out[which] }, { status: 201 });
  }
  return Response.json({ detail: "not found" }, { status: 404 });
} };`,
            },
          },
        },
      },
    });
    bindings.EVERY_APP_GATEWAY = { type: "worker", worker: "local-gateway" };
  }
  return { bindings, workers };
}

/** Upload images through the app's upload route as `role`. */
export async function upload(runtime, role, files) {
  const form = new FormData();
  for (const { name, type, bytes } of files)
    form.append("file", new Blob([bytes], { type }), name);
  return runtime.fetch("/api/uploads", { role, method: "POST", body: form });
}
