import { redirect } from "@sveltejs/kit";
import { ROLE_IDS } from "$lib/server/roles";
import { isMerchAdmin } from "$lib/server/merch/access";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ locals }) => {
  if (!locals.user) {
    redirect(302, "/auth/login");
  }

  return {
    user: locals.user,
    isArtist: (locals.user.roles ?? []).includes(ROLE_IDS.SERVER_ARTIST),
    canMerch: isMerchAdmin(locals.user),
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY || null,
  };
};
