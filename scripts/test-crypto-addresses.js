/* node scripts/test-crypto-addresses.js

   The three crypto addresses /support shows, checked against the values the owner gave and
   against the format each chain expects. Run it after touching
   public/assets/support-crypto.js.

   The expected values are written out here on purpose: the constant is the only place the page
   source carries them, and this is what catches a change to it that was not meant. */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '..');
const addresses = require(path.join(repo, 'public/assets/support-crypto.js'));

const EXPECTED = {
  evm: '0x73e82525dd6d9f2f74083234d1e20cdb0c722dac',
  solana: 'Ej7rzwt6KdZt5ZVQSYhxdVKKPUFUqEjxFZKK8SH8ApgA',
  bitcoin: 'bc1qeys6y2pvc4a4xk2vzgedv7wt73lfhcxvpxzg5g'
};

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BECH32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

function base58Bytes(text) {
  let value = 0n;
  for (const char of text) {
    const digit = BASE58.indexOf(char);
    if (digit < 0) throw new Error(`not base58: ${char}`);
    value = value * 58n + BigInt(digit);
  }
  let hex = value.toString(16);
  if (hex.length % 2) hex = '0' + hex;
  const body = Buffer.from(hex, 'hex');
  let leading = 0;
  while (leading < text.length && text[leading] === '1') leading += 1;
  return Buffer.concat([Buffer.alloc(leading), body]);
}

function bech32Polymod(values) {
  const generator = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let check = 1;
  for (const value of values) {
    const top = check >> 25;
    check = ((check & 0x1ffffff) << 5) ^ value;
    for (let i = 0; i < 5; i += 1) if ((top >> i) & 1) check ^= generator[i];
  }
  return check;
}

function decodeBech32(text) {
  const split = text.lastIndexOf('1');
  const hrp = text.slice(0, split);
  const data = Array.from(text.slice(split + 1), (char) => BECH32.indexOf(char));
  if (data.some((value) => value < 0)) throw new Error('not bech32');
  const expanded = [
    ...Array.from(hrp, (char) => char.charCodeAt(0) >> 5),
    0,
    ...Array.from(hrp, (char) => char.charCodeAt(0) & 31)
  ];
  const check = bech32Polymod(expanded.concat(data));
  const payload = data.slice(0, -6);
  let bits = 0;
  let acc = 0;
  const program = [];
  for (const value of payload.slice(1)) {
    acc = (acc << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      program.push((acc >> bits) & 0xff);
    }
  }
  return { hrp, check, version: payload[0], program: Buffer.from(program) };
}

function occurrencesInPageSource(needle) {
  const roots = [path.join(repo, 'public')];
  const text = new Set(['.html', '.js', '.css', '.svg', '.txt', '.xml', '.json']);
  let count = 0;
  const stack = [...roots];
  while (stack.length) {
    const entry = stack.pop();
    for (const item of fs.readdirSync(entry, { withFileTypes: true })) {
      const full = path.join(entry, item.name);
      if (item.isDirectory()) { stack.push(full); continue; }
      if (!text.has(path.extname(item.name))) continue;
      const body = fs.readFileSync(full, 'utf8');
      for (let at = body.indexOf(needle); at !== -1; at = body.indexOf(needle, at + 1)) count += 1;
    }
  }
  return count;
}

const results = [];

results.push(['the constant holds exactly the three addresses the owner gave',
  () => assert.deepEqual(addresses, EXPECTED)]);

results.push(['EVM: 0x followed by 40 lowercase hex digits',
  () => assert.match(addresses.evm, /^0x[0-9a-f]{40}$/)]);

results.push(['Solana: base58 that decodes to 32 bytes',
  () => assert.equal(base58Bytes(addresses.solana).length, 32)]);

results.push(['Bitcoin: bech32 checksum, witness v0, 20-byte program',
  () => {
    const decoded = decodeBech32(addresses.bitcoin);
    assert.equal(decoded.hrp, 'bc');
    assert.equal(decoded.check, 1, 'checksum must be bech32, not bech32m and not broken');
    assert.equal(decoded.version, 0);
    assert.equal(decoded.program.length, 20);
  }]);

for (const [chain, address] of Object.entries(EXPECTED)) {
  results.push([`${chain}: written once in the page source`, () => {
    assert.equal(occurrencesInPageSource(address), 1);
  }]);
}

let failed = 0;
for (const [name, check] of results) {
  try {
    check();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${error.message}`);
  }
}

console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
