/** Where an image is served from, and its download link. */
export const fileUrl = (id: string) => `/files/${id}`;
export const downloadUrl = (id: string) => `/files/${id}?download=1`;

export const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
export const ACCEPT_ATTR = ACCEPTED.join(",");
export const MAX_BYTES = 10 * 1024 * 1024;

export interface UploadedAsset {
  id: string;
  name: string;
  width: number | null;
  height: number | null;
}

/** Checks files before sending: the reason the first one can't go, or null. */
export function rejectReason(files: File[]): string | null {
  for (const file of files) {
    if (!ACCEPTED.includes(file.type)) {
      return `${file.name}: Use a PNG, JPEG or WebP image.`;
    }
    if (file.size > MAX_BYTES)
      return `${file.name}: Images can be up to 10 MB.`;
  }
  return null;
}

/** Adds images to the member's library. */
export async function uploadFiles(files: File[]): Promise<UploadedAsset[]> {
  const reason = rejectReason(files);
  if (reason) throw new Error(reason);
  const form = new FormData();
  for (const file of files) form.append("file", file);
  const response = await fetch("/api/uploads", { method: "POST", body: form });
  const body = (await response.json().catch(() => ({}))) as {
    assets?: UploadedAsset[];
    error?: string;
  };
  if (!response.ok || !body.assets) {
    throw new Error(body.error ?? "The upload didn't work.");
  }
  return body.assets;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    // Validation errors arrive as a JSON list of issues.
    try {
      const issues = JSON.parse(error.message) as { message?: string }[];
      if (Array.isArray(issues) && issues[0]?.message) return issues[0].message;
    } catch {
      // A plain message.
    }
    return error.message;
  }
  return "That didn't work.";
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function dimensions(width: number | null, height: number | null) {
  return width && height ? `${width} × ${height}` : null;
}
