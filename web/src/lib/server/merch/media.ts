/**
 * Pawtropolis Tech -- web/src/lib/server/merch/media.ts
 * WHAT: Takes in product pictures from an upload or an allowed supplier host.
 * WHY: A picture address comes from outside. Only named hosts are asked, a private
 *      address is refused, a redirect is not followed, and what arrives is decoded
 *      and written again, which also drops location data and anything hidden in it.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { BlockList, isIP } from "node:net";
import path from "node:path";
import sharp, { type OutputInfo } from "sharp";
import { imageHosts, mediaDir } from "./config";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_PIXELS = 50_000_000;
const LONG_SIDE = 1600;
const FILE_NAME = /^[a-f0-9]{32}\.webp$/;

export interface StoredImage {
  file: string;
  width: number;
  height: number;
}

export async function storeImage(bytes: Uint8Array): Promise<StoredImage> {
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error("The picture is larger than 10 MB");
  let result: { data: Buffer; info: OutputInfo };
  try {
    const picture = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "error" });
    const { format } = await picture.metadata();
    if (!format || !["jpeg", "png", "webp"].includes(format)) throw new Error("format");
    result = await picture
      .rotate()
      .resize(LONG_SIDE, LONG_SIDE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new Error("This is not a JPEG, PNG or WebP picture");
  }
  return write(result.data, result.info);
}

/** Our own drawings are SVG. An SVG from outside is never accepted. */
export async function storeDrawing(svg: string): Promise<StoredImage> {
  const { data, info } = await sharp(Buffer.from(svg))
    .webp({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
  return write(data, info);
}

async function write(data: Buffer, info: { width: number; height: number }): Promise<StoredImage> {
  const file = `${createHash("sha256").update(data).digest("hex").slice(0, 32)}.webp`;
  const target = path.join(mediaDir(), file);
  if (!existsSync(target)) {
    await mkdir(mediaDir(), { recursive: true });
    await writeFile(target, data);
  }
  return { file, width: info.width, height: info.height };
}

export async function readImage(name: string): Promise<Buffer | null> {
  if (!FILE_NAME.test(name)) return null;
  try {
    return await readFile(path.join(mediaDir(), name));
  } catch {
    return null;
  }
}

const PRIVATE = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  PRIVATE.addSubnet(net, bits, "ipv4");

/** Only public addresses. For IPv6 that is 2000::/3 without the ranges that wrap an IPv4 address. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !PRIVATE.check(address, "ipv4");
  if (family !== 6) return false;
  const lower = address.toLowerCase();
  return /^[23][0-9a-f]{3}:/.test(lower) && !/^(2001:0{0,3}:|2001:db8:|2002:)/.test(lower);
}

export type Resolve = (host: string) => Promise<string[]>;
const resolveHost: Resolve = async (host) =>
  (await lookup(host, { all: true })).map((entry) => entry.address);

export async function checkImageUrl(
  raw: string,
  hosts = imageHosts(),
  resolve: Resolve = resolveHost
): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("The picture address is not valid");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443")
  ) {
    throw new Error("The picture address has to be a plain https address");
  }
  if (!hosts.includes(url.hostname.toLowerCase()))
    throw new Error(`Pictures from ${url.hostname} are not allowed`);
  const addresses = await resolve(url.hostname);
  if (addresses.length === 0 || !addresses.every(isPublicAddress))
    throw new Error("The picture address leads into a private network");
  return url;
}

export async function fetchImage(raw: string): Promise<StoredImage> {
  const url = await checkImageUrl(raw);
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    headers: { accept: "image/jpeg,image/png,image/webp" },
  });
  if (!response.ok || !response.body)
    throw new Error(`The picture could not be loaded (${response.status})`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > MAX_IMAGE_BYTES) throw new Error("The picture is larger than 10 MB");
    chunks.push(chunk);
  }
  return storeImage(Buffer.concat(chunks));
}
