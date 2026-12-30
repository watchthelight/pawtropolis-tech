// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { error } from "@sveltejs/kit";
import { readImage } from "$lib/server/merch/media";
import type { RequestHandler } from "./$types";

/** The name is a hash of the content, so a picture never changes under its address. */
export const GET: RequestHandler = async ({ params }) => {
  const bytes = await readImage(params.file);
  if (!bytes) error(404, "Not found");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": "image/webp",
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
};
