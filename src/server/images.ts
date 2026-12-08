/** What an image file is, read from its first bytes. */
export interface ImageInfo {
  contentType: "image/png" | "image/jpeg" | "image/webp";
  width: number;
  height: number;
}

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const UNSUPPORTED_TYPE = "Use a PNG, JPEG or WebP image.";
export const TOO_LARGE = "Images can be up to 10 MB.";

export const EXTENSIONS: Record<ImageInfo["contentType"], string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** The type and pixel size of a PNG, JPEG or WebP image, or null for anything else. */
export function sniffImage(bytes: Uint8Array): ImageInfo | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = (i: number) => bytes[i];
  if (
    bytes.length >= 24 &&
    at(0) === 0x89 &&
    at(1) === 0x50 &&
    at(2) === 0x4e &&
    at(3) === 0x47
  ) {
    return {
      contentType: "image/png",
      width: view.getUint32(16),
      height: view.getUint32(20),
    };
  }
  if (bytes.length >= 4 && at(0) === 0xff && at(1) === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (at(offset) !== 0xff) {
        offset++;
        continue;
      }
      const marker = at(offset + 1)!;
      if (
        marker === 0xd8 ||
        marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd7)
      ) {
        offset += 2;
        continue;
      }
      const length = view.getUint16(offset + 2);
      const isFrame =
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc;
      if (isFrame) {
        return {
          contentType: "image/jpeg",
          height: view.getUint16(offset + 5),
          width: view.getUint16(offset + 7),
        };
      }
      offset += 2 + length;
    }
    return null;
  }
  if (
    bytes.length >= 30 &&
    text(bytes, 0, 4) === "RIFF" &&
    text(bytes, 8, 4) === "WEBP"
  ) {
    const kind = text(bytes, 12, 4);
    if (kind === "VP8X") {
      return {
        contentType: "image/webp",
        width: 1 + uint24(bytes, 24),
        height: 1 + uint24(bytes, 27),
      };
    }
    if (kind === "VP8 ") {
      return {
        contentType: "image/webp",
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      };
    }
    if (kind === "VP8L") {
      const b = view.getUint32(21, true);
      return {
        contentType: "image/webp",
        width: 1 + (b & 0x3fff),
        height: 1 + ((b >> 14) & 0x3fff),
      };
    }
  }
  return null;
}

function text(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function uint24(bytes: Uint8Array, start: number): number {
  return bytes[start]! | (bytes[start + 1]! << 8) | (bytes[start + 2]! << 16);
}

/** Bytes from whatever an image model answers: a stream, a buffer or base64. */
export async function toBytes(result: unknown): Promise<Uint8Array> {
  if (result instanceof Uint8Array) return result;
  if (result instanceof ArrayBuffer) return new Uint8Array(result);
  if (result instanceof ReadableStream) {
    return new Uint8Array(await new Response(result).arrayBuffer());
  }
  if (result && typeof result === "object" && "image" in result) {
    const image = (result as { image: unknown }).image;
    if (typeof image === "string") return fromBase64(image);
    return toBytes(image);
  }
  throw new Error("The model returned no image.");
}

export function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** A data: URL's bytes. */
export function fromDataUrl(url: string): Uint8Array {
  const comma = url.indexOf(",");
  if (comma < 0 || !url.slice(0, comma).endsWith(";base64")) {
    throw new Error("Unreadable result.");
  }
  return fromBase64(url.slice(comma + 1));
}
