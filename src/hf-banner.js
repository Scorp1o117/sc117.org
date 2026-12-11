// The only server code on sc117.org: /support/hf-banner, the image Hugging Face
// model cards embed as <img src="https://sc117.org/support/hf-banner?r=REPO_NAME">.
// Every other request falls through to the static assets, exactly as before.

const STYLES = ["cafe", "night", "watercolor"];

// The visitor's first language preference, by q value; "" when there is none.
function firstLanguage(header) {
  if (!header) return "";
  const preferences = [];
  header.split(",").forEach((part, index) => {
    const [tag, ...parameters] = part.trim().split(";");
    let q = 1;
    for (const parameter of parameters) {
      const match = /^\s*q\s*=\s*([0-9.]+)\s*$/i.exec(parameter);
      if (match) q = Number(match[1]);
    }
    if (tag && q > 0) preferences.push({ tag: tag.trim().toLowerCase(), q, index });
  });
  preferences.sort((a, b) => b.q - a.q || a.index - b.index);
  return preferences.length ? preferences[0].tag : "";
}

function isChinese(header) {
  const tag = firstLanguage(header);
  return tag === "zh" || tag.startsWith("zh-");
}

function acceptsWebp(header) {
  if (!header) return false;
  return header.split(",").some((part) => {
    const [type, ...parameters] = part.trim().split(";");
    if (type.trim().toLowerCase() !== "image/webp") return false;
    return !parameters.some((parameter) => /^\s*q\s*=\s*0(\.0+)?\s*$/i.test(parameter));
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // ?r=<repo> is informational only: it is never read and never fails the request.
    if (url.pathname !== "/support/hf-banner") return env.ASSETS.fetch(request);

    const language = isChinese(request.headers.get("Accept-Language")) ? "zh" : "en";
    const style = STYLES[Math.floor(Math.random() * STYLES.length)];
    const webp = acceptsWebp(request.headers.get("Accept"));
    const banner = new URL(`/support/banners/${style}-${language}.${webp ? "webp" : "jpg"}`, url);

    const asset = await env.ASSETS.fetch(
      new Request(banner, { method: request.method === "HEAD" ? "HEAD" : "GET" })
    );
    const headers = new Headers(asset.headers);
    headers.set("Content-Type", webp ? "image/webp" : "image/jpeg");
    headers.set("Cache-Control", "public, max-age=600");
    headers.set("Vary", "Accept, Accept-Language");
    return new Response(asset.body, { status: asset.status, headers });
  },
};
