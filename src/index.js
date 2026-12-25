// The site's server code. Static assets answer first, so this only sees the paths no asset
// matches: the Hugging Face banner, the supporters list, the three ways an entry arrives
// (Ko-fi push, Afdian push, a crypto claim) and the owner's review page.

import { hfBanner } from "./hf-banner.mjs";
import { withNotFoundPage } from "./not-found.mjs";
import { backfillAfdian, handleAfdianWebhook } from "./supporters/afdian.mjs";
import { handleAdminApi, handleAdminPage } from "./supporters/admin.mjs";
import { handleClaim } from "./supporters/claim.mjs";
import { handleKofiWebhook } from "./supporters/kofi.mjs";
import { handlePublicList } from "./supporters/public-list.mjs";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/support/hf-banner") return hfBanner(request, env, url);
    if (path === "/support/api/supporters") return handlePublicList(request, env, ctx);
    if (path === "/support/api/claim") return handleClaim(request, env);
    if (path === "/support/api/webhook/kofi") return handleKofiWebhook(request, env);
    if (path === "/support/api/webhook/afdian") return handleAfdianWebhook(request, env);
    if (path === "/support/admin" || path === "/support/admin/") return handleAdminPage(request, env);
    if (path.startsWith("/support/api/admin/")) return handleAdminApi(request, env);

    return withNotFoundPage(request, env);
  },

  // the Afdian backfill, on the cron trigger in wrangler.jsonc: it picks up any order a missed
  // webhook did not deliver
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      backfillAfdian(env).catch((error) => {
        console.error("Afdian backfill failed", error);
      })
    );
  }
};
