// /support/hf-banner: the image Hugging Face model cards embed as
// <img src="https://sc117.org/support/hf-banner?r=REPO_NAME">. Everything else on the site is a
// static asset; src/index.js routes this one path here and hands the rest to the assets.

const STYLES = ["cafe", "night", "watercolor"];
// Hugging Face is an English-language site, so model cards always get the English banner.
const LANGUAGE = "en";

function acceptsWebp(header) {
  if (!header) return false;
  return header.split(",").some((part) => {
    const [type, ...parameters] = part.trim().split(";");
    if (type.trim().toLowerCase() !== "image/webp") return false;
    return !parameters.some((parameter) => /^\s*q\s*=\s*0(\.0+)?\s*$/i.test(parameter));
  });
}

export async function hfBanner(request, env, url) {
  // ?r=<repo> is informational only: it is never read and never fails the request.
  const style = STYLES[Math.floor(Math.random() * STYLES.length)];
  const webp = acceptsWebp(request.headers.get("Accept"));
  const banner = new URL(`/support/banners/${style}-${LANGUAGE}.${webp ? "webp" : "jpg"}`, url);

  const asset = await env.ASSETS.fetch(
    new Request(banner, { method: request.method === "HEAD" ? "HEAD" : "GET" })
  );
  const headers = new Headers(asset.headers);
  headers.set("Content-Type", webp ? "image/webp" : "image/jpeg");
  headers.set("Cache-Control", "public, max-age=600");
  headers.set("Vary", "Accept");
  return new Response(asset.body, { status: asset.status, headers });
}
