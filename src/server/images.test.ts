import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { fromDataUrl, sniffImage, toBase64 } from "./images";

function png(width: number, height: number): Uint8Array {
  const header = Buffer.alloc(25);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(header);
  header.writeUInt32BE(13, 8);
  header.write("IHDR", 12, "ascii");
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  return new Uint8Array(Buffer.concat([header, deflateSync(Buffer.alloc(4))]));
}

describe("sniffImage", () => {
  it("reads a PNG's size", () => {
    expect(sniffImage(png(1344, 768))).toEqual({
      contentType: "image/png",
      width: 1344,
      height: 768,
    });
  });
  it("reads a JPEG's frame size", () => {
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11,
      0x08, 0x01, 0x2c, 0x02, 0x58, 0x03, 0, 0, 0, 0, 0, 0,
    ]);
    expect(sniffImage(jpeg)).toEqual({
      contentType: "image/jpeg",
      width: 600,
      height: 300,
    });
  });
  it("reads a lossless WebP's size", () => {
    const webp = new Uint8Array(30);
    webp.set(Buffer.from("RIFF"), 0);
    webp.set(Buffer.from("WEBPVP8L"), 8);
    const bits = (640 - 1) | ((480 - 1) << 14);
    new DataView(webp.buffer).setUint32(21, bits, true);
    expect(sniffImage(webp)).toEqual({
      contentType: "image/webp",
      width: 640,
      height: 480,
    });
  });
  it("refuses anything else", () => {
    expect(
      sniffImage(new TextEncoder().encode("GIF89a.................")),
    ).toBe(null);
  });
  it("round-trips data URLs", () => {
    const bytes = png(2, 3);
    expect(fromDataUrl(`data:image/png;base64,${toBase64(bytes)}`)).toEqual(
      bytes,
    );
  });
});
