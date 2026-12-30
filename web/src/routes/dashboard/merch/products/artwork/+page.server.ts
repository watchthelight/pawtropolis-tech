// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import { attempt, flag, text } from "$lib/server/merch/form";
import { approveArtwork, listArtworks, newArtworkRevision } from "$lib/server/merch/products";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals }) => {
  requireMerch(locals);
  return { artworks: listArtworks() };
};

export const actions: Actions = {
  approve: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(() => {
      if (!flag(form, "seen")) throw new Error("Tick the box first");
      approveArtwork(text(form, "ref"), true, actor);
      return `${text(form, "ref")} is approved`;
    });
  },
  revoke: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(() => {
      approveArtwork(text(form, "ref"), false, actor);
      return `${text(form, "ref")} is no longer approved. Its variants stopped selling.`;
    });
  },
  revision: async ({ locals, request }) => {
    const actor = requireMerch(locals).id;
    const form = await request.formData();
    return attempt(() => {
      newArtworkRevision(text(form, "ref"), actor);
      return `${text(form, "ref")} has a new revision. Approve it before it sells again.`;
    });
  },
};
