// 爱发电 (Afdian) signatures.
//
// API requests: https://guide.afdian.com/creator/developer
//   sign = md5(token + "params" + params + "ts" + ts + "user_id" + user_id)
//   The guide's own example is the test vector in test/afdian.test.mjs.
//
// Webhook pushes: since 2025-07-01 the order carries a `sign` field, an RSA-SHA256 (PKCS#1 v1.5)
// signature over out_trade_no + user_id + plan_id + total_amount, base64 encoded. The guide page
// above still describes the push without it, so the signed string and the platform public key
// below are the ones nonebot-adapter-afdian 0.2.1 ships and documents as taken from Afdian's
// developer documentation (nonebot/adapters/afdian/signature.py). If Afdian ever changes either,
// set AFDIAN_WEBHOOK_PUBLIC_KEY to the new PEM and the pushes that fail to verify are dropped
// rather than accepted — the order backfill then picks them up through the API.

const SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
];

const SINE = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296));

/** MD5 (RFC 1321) of a string, lowercase hex. Web Crypto has no MD5 and this is the one place
 *  the site needs it. */
export function md5Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const bits = bytes.length * 8;
  const padded = new Uint8Array(((bytes.length + 8) >> 6) * 64 + 64);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, bits >>> 0, true);
  view.setUint32(padded.length - 4, Math.floor(bits / 4294967296), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const words = new Int32Array(16);

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) words[i] = view.getInt32(offset + i * 4, true);
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i += 1) {
      let f;
      let g;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const sum = (f + a + SINE[i] + words[g]) | 0;
      a = d;
      d = c;
      c = b;
      const shift = SHIFTS[i];
      b = (b + ((sum << shift) | (sum >>> (32 - shift)))) | 0;
    }
    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }

  const out = new DataView(new ArrayBuffer(16));
  out.setInt32(0, a0, true);
  out.setInt32(4, b0, true);
  out.setInt32(8, c0, true);
  out.setInt32(12, d0, true);
  return Array.from(new Uint8Array(out.buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The signature Afdian's API expects for a request. */
export function afdianApiSign(token, paramsJson, ts, userId) {
  return md5Hex(`${token}params${paramsJson}ts${ts}user_id${userId}`);
}

export const AFDIAN_PLATFORM_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAwwdaCg1Bt+UKZKs0R54y
lYnuANma49IpgoOwNmk3a0rhg/PQuhUJ0EOZSowIC44l0K3+fqGns3Ygi4AfmEfS
4EKbdk1ahSxu7Zkp2rHMt+R9GarQFQkwSS/5x1dYiHNVMiR8oIXDgjmvxuNes2Cr
8fw9dEF0xNBKdkKgG2qAawcN1nZrdyaKWtPVT9m2Hl0ddOO9thZmVLFOb9NVzgYf
jEgI+KWX6aY19Ka/ghv/L4t1IXmz9pctablN5S0CRWpJW3Cn0k6zSXgjVdKm4uN7j
RlgSRaf/Ind46vMCm3N2sgwxu/g3bnooW+db0iLo13zzuvyn727Q3UDQ0MmZcEWM
QIDAQAB
-----END PUBLIC KEY-----`;

function base64Bytes(text) {
  const binary = atob(text.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The exact bytes Afdian signs for a webhook order. */
export function afdianWebhookSignedString(order) {
  return `${order.out_trade_no}${order.user_id}${order.plan_id}${order.total_amount}`;
}

/** Verifies the RSA-SHA256 signature on a webhook order. Any malformed input is a failure. */
export async function verifyAfdianWebhookSign(order, publicKeyPem = AFDIAN_PLATFORM_PUBLIC_KEY) {
  if (!order || typeof order.sign !== "string" || !order.sign) return false;
  try {
    const key = await crypto.subtle.importKey(
      "spki",
      base64Bytes(publicKeyPem.replace(/-----[A-Z ]+-----/g, "")),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    return await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      base64Bytes(order.sign),
      new TextEncoder().encode(afdianWebhookSignedString(order))
    );
  } catch {
    return false;
  }
}
