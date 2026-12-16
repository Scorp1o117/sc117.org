// Cloudflare Access is the only thing that lets the owner in. There is no password and no login
// form in this code: the edge has already authenticated the visitor and handed the Worker a
// signed assertion, and this checks that signature, the audience of the Access application and
// the email on it.
//
// Fail closed: no assertion, no configuration, a wrong audience, somebody else's email — all of
// them answer 403.

const JWKS_TTL_MS = 60 * 60 * 1000;
let jwks = { domain: null, keys: [], expires: 0 };

function base64UrlBytes(part) {
  const padded = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodePart(part) {
  return JSON.parse(new TextDecoder().decode(base64UrlBytes(part)));
}

async function publicKeyFor(teamDomain, kid) {
  const now = Date.now();
  if (jwks.domain !== teamDomain || now > jwks.expires) {
    const response = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`, {
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error(`Access certificates answered ${response.status}`);
    const body = await response.json();
    jwks = { domain: teamDomain, keys: body.keys || [], expires: now + JWKS_TTL_MS };
  }
  const jwk = jwks.keys.find((key) => key.kid === kid && key.kty === "RSA");
  if (!jwk) return null;
  return crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
}

/**
 * Returns { ok: true, email } for the owner and { ok: false, reason } for everyone else.
 * Needs CF_ACCESS_TEAM_DOMAIN, CF_ACCESS_AUD and SUPPORTERS_ADMIN_EMAIL in the environment.
 */
export async function verifyAccess(request, env) {
  const teamDomain = env.CF_ACCESS_TEAM_DOMAIN;
  const audience = env.CF_ACCESS_AUD;
  const adminEmail = env.SUPPORTERS_ADMIN_EMAIL;
  if (!teamDomain || !audience || !adminEmail) return { ok: false, reason: "not_configured" };

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return { ok: false, reason: "no_assertion" };
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed" };

  let header;
  let payload;
  try {
    header = decodePart(parts[0]);
    payload = decodePart(parts[1]);
  } catch {
    return { ok: false, reason: "malformed" };
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== `https://${teamDomain}`) return { ok: false, reason: "issuer" };
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(audience)) return { ok: false, reason: "audience" };
  if (typeof payload.exp !== "number" || payload.exp <= now) return { ok: false, reason: "expired" };
  if (typeof payload.nbf === "number" && payload.nbf > now + 60) return { ok: false, reason: "not_yet" };
  const email = String(payload.email || "").toLowerCase();
  if (email !== String(adminEmail).toLowerCase()) return { ok: false, reason: "not_owner" };

  let key = null;
  try {
    key = await publicKeyFor(teamDomain, header.kid);
  } catch {
    return { ok: false, reason: "certificates_unreachable" };
  }
  if (!key) return { ok: false, reason: "unknown_key" };

  const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, base64UrlBytes(parts[2]), signed);
  return valid ? { ok: true, email } : { ok: false, reason: "signature" };
}
