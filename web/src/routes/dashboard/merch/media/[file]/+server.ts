// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { error } from "@sveltejs/kit";
import { requireMerch } from "$lib/server/merch/access";
import { readImage } from "$lib/server/merch/media";
import type { RequestHandler } from "./$types";

/** Pictures of drafts too, so only for the workspace. */
export const GET: RequestHandler = async ({ locals, params }) => {
  requireMerch(locals);
  const bytes = await readImage(params.file);
  if (!bytes) error(404, "Not found");
  return new Response(new Uint8Array(bytes), { headers: { "content-type": "image/webp" } });
};
