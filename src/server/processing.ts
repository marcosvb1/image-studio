import { integrationFetch, integrationStatus } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { fromDataUrl } from "./images";

/** Whether the image-processing service is set up. */
export async function processingReady(): Promise<boolean> {
  try {
    const status = await integrationStatus({ env, provider: "replicate" });
    return status.ready;
  } catch {
    return false;
  }
}

const API = "https://api.replicate.com/v1";

// Pinned model versions, so results don't change under the app.
const VERSIONS = {
  classic:
    "nightmareai/real-esrgan:f121d640bd286e1fdc67f9799164c1d5be36ff74576ee11c803ae5b665dd46aa",
  creative:
    "philz1337x/clarity-upscaler:dfad41707589d68ecdccd1dfa600d55a208f9310748e44bfe35b4a6291453d5e",
  cutout:
    "851-labs/background-remover:a029dff38972b5fda4ec5d75d7d1cd25aeff621d2cf4946a41055d7db66b80bc",
} as const;

export type ProcessingRequest =
  | { kind: "upscale"; model: "classic"; scale: number }
  | {
      kind: "upscale";
      model: "creative";
      scale: number;
      creativity: number;
      resemblance: number;
    }
  | { kind: "cutout" };

interface Prediction {
  id: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "canceled";
  output?: unknown;
  error?: unknown;
}

/** Runs one image through the service in background work and returns the result's bytes. */
export async function processImage(
  image: { bytes: Uint8Array; contentType: string; name: string },
  request: ProcessingRequest,
): Promise<Uint8Array> {
  const call = integrationFetch({
    env,
    provider: "replicate",
    for: { background: true },
  });
  const form = new FormData();
  form.append(
    "content",
    new Blob([image.bytes as Uint8Array<ArrayBuffer>], {
      type: image.contentType,
    }),
    image.name,
  );
  const uploaded = await call(`${API}/files`, { method: "POST", body: form });
  if (!uploaded.ok) throw new Error(await failure(uploaded));
  const file = (await uploaded.json()) as { urls?: { get?: string } };
  const imageUrl = file.urls?.get;
  if (!imageUrl) throw new Error("The image service didn't accept the image.");

  const { version, input } = modelInput(request, imageUrl);
  const created = await call(`${API}/predictions`, {
    method: "POST",
    headers: { "content-type": "application/json", prefer: "wait=60" },
    body: JSON.stringify({ version, input }),
  });
  if (!created.ok) throw new Error(await failure(created));
  let prediction = (await created.json()) as Prediction;

  const deadline = Date.now() + 10 * 60_000;
  while (
    prediction.status === "starting" ||
    prediction.status === "processing"
  ) {
    if (Date.now() > deadline) throw new Error("The image service timed out.");
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const polled = await call(`${API}/predictions/${prediction.id}`);
    if (!polled.ok) throw new Error(await failure(polled));
    prediction = (await polled.json()) as Prediction;
  }
  if (prediction.status !== "succeeded") {
    throw new Error(
      typeof prediction.error === "string" && prediction.error
        ? prediction.error.slice(0, 300)
        : "The image service couldn't process this image.",
    );
  }
  const output = Array.isArray(prediction.output)
    ? prediction.output[0]
    : prediction.output;
  if (typeof output !== "string")
    throw new Error("The image service returned no image.");
  if (output.startsWith("data:")) return fromDataUrl(output);
  const response = await fetch(output);
  if (!response.ok) throw new Error("The result couldn't be downloaded.");
  return new Uint8Array(await response.arrayBuffer());
}

function modelInput(request: ProcessingRequest, image: string) {
  if (request.kind === "cutout") {
    return { version: VERSIONS.cutout, input: { image, format: "png" } };
  }
  if (request.model === "classic") {
    return {
      version: VERSIONS.classic,
      input: { image, scale: request.scale, face_enhance: false },
    };
  }
  return {
    version: VERSIONS.creative,
    input: {
      image,
      scale_factor: request.scale,
      // The sliders run 0-10; the model takes 0-1 and 0-3.
      creativity: request.creativity / 10,
      resemblance: (request.resemblance / 10) * 3,
      output_format: "png",
    },
  };
}

async function failure(response: Response): Promise<string> {
  if (response.status === 503 || response.status === 409) {
    return "The image service isn't set up.";
  }
  const text = await response.text().catch(() => "");
  try {
    const body = JSON.parse(text) as { detail?: unknown; message?: unknown };
    const detail = body.detail ?? body.message;
    if (typeof detail === "string" && detail) return detail.slice(0, 300);
  } catch {
    // Not JSON.
  }
  return `The image service answered ${response.status}.`;
}
