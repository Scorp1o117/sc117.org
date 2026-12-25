// The 404 page. Requests that no asset matches end up in the Worker; a browser asking for a page
// gets public/404.html with status 404, everything else keeps the plain empty 404.
//
// Do not replace this with "not_found_handling": "404-page" in wrangler.jsonc: at this
// compatibility date browser navigations would then be answered with the 404 page before the
// Worker runs, which breaks /support/admin and /support/hf-banner.

export async function withNotFoundPage(request, env) {
  const response = await env.ASSETS.fetch(request);
  if (response.status !== 404) return response;
  if (request.method !== "GET" && request.method !== "HEAD") return response;
  if (!(request.headers.get("accept") ?? "").includes("text/html")) return response;

  // html_handling serves 404.html at /404
  const page = await env.ASSETS.fetch(new Request(new URL("/404", request.url), { method: request.method }));
  if (page.status !== 200) return response;
  return new Response(page.body, { status: 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
