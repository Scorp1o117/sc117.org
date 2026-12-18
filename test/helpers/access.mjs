export async function localAdminAccess() {
  const env = {
    CF_ACCESS_TEAM_DOMAIN: "supporters-test.cloudflareaccess.com",
    CF_ACCESS_AUD: "supporters-test",
    SUPPORTERS_ADMIN_EMAIL: "owner@example.test"
  };
  const keys = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const jwk = { ...await crypto.subtle.exportKey("jwk", keys.publicKey), kid: "local-test" };
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", kid: jwk.kid });
  const payload = encode({
    iss: `https://${env.CF_ACCESS_TEAM_DOMAIN}`,
    aud: env.CF_ACCESS_AUD,
    email: env.SUPPORTERS_ADMIN_EMAIL,
    exp: Math.floor(Date.now() / 1000) + 3600
  });
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", keys.privateKey, new TextEncoder().encode(`${header}.${payload}`)
  );
  const assertion = `${header}.${payload}.${Buffer.from(signature).toString("base64url")}`;
  const certificates = { keys: [jwk] };
  return { env, assertion, certificates };
}
