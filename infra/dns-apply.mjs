#!/usr/bin/env node
// infra/dns-apply.mjs — idempotent DNS applier for the sc117.org zone.
//
// Default is a DRY RUN: it prints a plan and exits 0 without touching anything.
//   node infra/dns-apply.mjs                  # plan only
//   node infra/dns-apply.mjs --apply          # create + update managed records
//   node infra/dns-apply.mjs --apply --prune  # also delete managed records that
//                                             # are no longer in dns.json
//   node infra/dns-apply.mjs --zone sc117.org # zone to read (default: dns.json
//                                             # `zone`, else sc117.org)
//
// Ownership rules (hard):
//   * A record is "ours" only if its comment starts with `managed_comment_prefix`
//     from infra/dns.json ("managed-by: sc117-infra").
//   * Records without that prefix are never created over, updated or deleted.
//     If one squats on a name/type we want, the plan reports it as blocked.
//   * Records the applier must not own are declared as such:
//       - `worker_managed` in infra/dns.json: Cloudflare-created records such as
//         the sc117.org AAAA placeholder that backs a Worker custom domain. They
//         are read-only in the API, so they are shown for context and skipped;
//         a managed record may never share their name/type.
//       - `"managed": false` on an entry inside `records`: skipped, with the same
//         protection (never created, updated, pruned or diffed).
//   * Deletions only happen with --apply AND --prune. --apply alone never deletes,
//     and skipped names are never prunable.
//
// Exit codes: 0 success (including a dry run with blocked items), 1 failure
// (live state unreadable, bad dns.json, or an API call failed).
//
// The Cloudflare token is never printed. Nothing from the environment is echoed.

import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const SPEC_PATH = path.join(HERE, 'dns.json');

// ---------- output helpers -------------------------------------------------

const out = (line = '') => process.stdout.write(`${line}\n`);
const err = (line = '') => process.stderr.write(`${line}\n`);

function redact(text) {
  let s = String(text ?? '');
  const secrets = [process.env.CLOUDFLARE_API_TOKEN, process.env.CLOUDFLARE_API_KEY].filter(
    (v) => typeof v === 'string' && v.length >= 8,
  );
  for (const secret of secrets) s = s.split(secret).join('[redacted]');
  return s;
}

function fail(message) {
  err(`error: ${redact(message)}`);
  process.exit(1);
}

// ---------- cf CLI --------------------------------------------------------
// JSON bodies must reach the API byte for byte. On Windows the `cf` shim is a
// .cmd file, and routing a JSON string through cmd.exe mangles the quotes, so
// we resolve the real Node entry point and spawn it without a shell.

function resolveCf() {
  if (process.env.CF_CLI) {
    // CF_CLI may point at the cf binary itself or, for offline testing, at a
    // Node script that answers the same argument list.
    const override = process.env.CF_CLI;
    if (override.endsWith('.js') || override.endsWith('.mjs')) {
      return { cmd: process.execPath, prefix: [override] };
    }
    return { cmd: override, prefix: [] };
  }
  if (process.platform !== 'win32') return { cmd: 'cf', prefix: [] };

  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of ['cf.cmd', 'cf.exe', 'cf']) {
      const shim = path.join(dir, name);
      if (!existsSync(shim)) continue;
      const jsBin = path.join(dir, 'node_modules', 'cf', 'bin', 'cf');
      if (existsSync(jsBin)) return { cmd: process.execPath, prefix: [jsBin] };
      if (name === 'cf.exe') return { cmd: shim, prefix: [] };
    }
  }
  return { cmd: 'cf', prefix: [] };
}

const CF = resolveCf();

function runCf(args) {
  const res = spawnSync(CF.cmd, [...CF.prefix, ...args], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    env: process.env,
  });
  if (res.error) {
    return { ok: false, stdout: '', stderr: String(res.error.message) };
  }
  return { ok: res.status === 0, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

function parseJsonOutput(stdout) {
  const text = stdout.trim();
  if (!text) return null;
  const first = text[0];
  if (first === '[' || first === '{') {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  // The cf CLI prints `result_info: {...}` diagnostics; the payload follows.
  const start = text.search(/^[[{]/m);
  if (start === -1) return null;
  try {
    return JSON.parse(text.slice(start));
  } catch {
    return null;
  }
}

// ---------- args ----------------------------------------------------------

function parseArgs(argv) {
  const opts = { apply: false, prune: false, zone: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') opts.apply = true;
    else if (arg === '--prune') opts.prune = true;
    else if (arg === '--zone') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) fail('--zone needs a value, e.g. --zone sc117.org');
      opts.zone = value;
      i += 1;
    } else if (arg.startsWith('--zone=')) opts.zone = arg.slice('--zone='.length);
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else fail(`unknown argument: ${arg} (try --help)`);
  }
  return opts;
}

const HELP = `infra/dns-apply.mjs — idempotent DNS applier for sc117.org

  node infra/dns-apply.mjs [--apply] [--prune] [--zone <name>]

  (no flags)      dry run: print the plan, change nothing, exit 0
  --apply         perform creates and updates for managed records
  --prune         allow deletions of managed records missing from dns.json
                  (never implied by --apply; deletions also need --apply)
  --zone <name>   zone to read (default: "zone" in infra/dns.json, else sc117.org)

Only records whose comment starts with "managed-by: sc117-infra" are ever
touched. Records listed in "worker_managed" (or flagged "managed": false) are
Cloudflare-owned, e.g. the sc117.org apex AAAA that backs the Worker custom
domain, and are never created, updated or deleted here.
Live state is read with: cf dns records list -z <zone> --per-page 1000`;

// ---------- spec ----------------------------------------------------------

function loadSpec() {
  let raw;
  try {
    raw = readFileSync(SPEC_PATH, 'utf8');
  } catch (e) {
    fail(`cannot read ${SPEC_PATH}: ${e.message}`);
  }
  let spec;
  try {
    spec = JSON.parse(raw);
  } catch (e) {
    fail(`infra/dns.json is not valid JSON: ${e.message}`);
  }
  const prefix = spec.managed_comment_prefix;
  if (typeof prefix !== 'string' || prefix.length === 0) {
    fail('infra/dns.json needs a non-empty "managed_comment_prefix" string');
  }
  const records = Array.isArray(spec.records) ? spec.records : fail('infra/dns.json needs a "records" array');
  const seen = new Map();
  const desired = [];
  const skipped = [];
  records.forEach((rec, index) => {
    const where = `infra/dns.json records[${index}]`;
    if (!rec || typeof rec !== 'object') fail(`${where} must be an object`);
    const name = String(rec.name ?? '').trim().toLowerCase();
    const type = String(rec.type ?? '').trim().toUpperCase();
    if (!name) fail(`${where} is missing "name"`);
    if (!type) fail(`${where} (${name}) is missing "type"`);
    const key = `${name}|${type}`;
    if (seen.has(key)) fail(`${where} duplicates ${name} ${type} (also declared ${seen.get(key)})`);
    seen.set(key, `records[${index}]`);

    // Opt-out escape hatch: "managed": false means "describe it, never own it".
    if (rec.managed === false) {
      skipped.push({
        name,
        type,
        key,
        content: typeof rec.content === 'string' ? rec.content.trim() : null,
        proxied: rec.proxied === true,
        ttl: Number.isInteger(rec.ttl) ? rec.ttl : 1,
        owner: typeof rec.owner === 'string' ? rec.owner : 'not managed by this tool ("managed": false)',
        why: typeof rec.why === 'string' ? rec.why : '',
        note: typeof rec.note === 'string' ? rec.note : '',
      });
      return;
    }
    if (rec.managed !== undefined && rec.managed !== true) {
      fail(`${where} (${name} ${type}) "managed" must be true or false when present`);
    }

    if (typeof rec.content !== 'string' || rec.content.trim() === '') {
      fail(`${where} (${name} ${type}) is missing "content"`);
    }
    const comment = typeof rec.comment === 'string' ? rec.comment : '';
    if (!comment.startsWith(prefix)) {
      fail(`${where} (${name} ${type}) comment must start with "${prefix}"`);
    }
    desired.push({
      name,
      type,
      content: rec.content.trim(),
      proxied: rec.proxied === true,
      ttl: Number.isInteger(rec.ttl) ? rec.ttl : 1,
      comment,
      why: typeof rec.why === 'string' ? rec.why : '',
      key,
    });
  });

  // Cloudflare-owned records (Worker custom domains and friends). Declared so the
  // file describes the whole zone, skipped so the applier never fights Cloudflare.
  const workerList = spec.worker_managed === undefined ? [] : spec.worker_managed;
  if (!Array.isArray(workerList)) fail('infra/dns.json "worker_managed" must be an array when present');
  const workerManaged = workerList.map((rec, index) => {
    const where = `infra/dns.json worker_managed[${index}]`;
    if (!rec || typeof rec !== 'object') fail(`${where} must be an object`);
    const name = String(rec.name ?? '').trim().toLowerCase();
    const type = String(rec.type ?? '').trim().toUpperCase();
    if (!name) fail(`${where} is missing "name"`);
    if (!type) fail(`${where} (${name}) is missing "type"`);
    const key = `${name}|${type}`;
    if (seen.has(key)) {
      fail(
        `${where} (${name} ${type}) is Cloudflare-owned but also declared as ${seen.get(key)}; ` +
          'a Worker-managed name must not be a managed record — move it out of "records".',
      )
    }
    // A CNAME/A/AAAA on a Worker-owned name is the exact failure this guard exists for:
    // Cloudflare would recreate its placeholder and the two records would fight.
    const addressish = new Set(['A', 'AAAA', 'CNAME']);
    if (addressish.has(type)) {
      const collision = [...seen.entries()].find(
        ([otherKey, where]) => !where.startsWith('worker_managed') && otherKey.split('|')[0] === name && addressish.has(otherKey.split('|')[1].toUpperCase()),
      );
      if (collision) {
        fail(
          `${where} (${name} ${type}) is a Cloudflare-owned Worker custom domain but ` +
            `${collision[1]} already claims ${name} with an address/CNAME record; ` +
            'the applier would fight Cloudflare for the same name — remove that record from "records".',
        );
      }
    }
    seen.set(key, `worker_managed[${index}]`);
    return {
      name,
      type,
      key,
      content: typeof rec.content === 'string' ? rec.content.trim() : null,
      proxied: rec.proxied === true,
      ttl: Number.isInteger(rec.ttl) ? rec.ttl : 1,
      owner: typeof rec.owner === 'string' ? rec.owner : 'Cloudflare-owned',
      why: typeof rec.why === 'string' ? rec.why : '',
      note: typeof rec.note === 'string' ? rec.note : '',
    };
  });

  const skippedKeys = new Set([...skipped, ...workerManaged].map((rec) => rec.key));
  return {
    prefix,
    desired,
    skipped,
    workerManaged,
    skippedKeys,
    zone: typeof spec.zone === 'string' ? spec.zone : null,
  };
}

// ---------- live records --------------------------------------------------

function readLive(zone) {
  const res = runCf(['dns', 'records', 'list', '-z', zone, '--per-page', '1000']);
  if (!res.ok) {
    const detail = redact(res.stderr || res.stdout || 'no output').trim();
    fail(
      `cannot read live DNS records for zone "${zone}" via "cf dns records list": ${detail}\n` +
        'hint: run "cf whoami" and "cf zones list" to check the local cf CLI session.',
    );
  }
  const parsed = parseJsonOutput(res.stdout);
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.result) ? parsed.result : null;
  if (!list) {
    fail(`"cf dns records list -z ${zone}" did not return a JSON record list; refusing to guess.`);
  }
  if (list.length >= 1000) {
    fail('live zone returned 1000+ records; pagination is not implemented, refusing to diff a partial list.');
  }
  return list.map((rec) => ({
    id: rec.id,
    name: String(rec.name ?? '').toLowerCase(),
    type: String(rec.type ?? '').toUpperCase(),
    content: String(rec.content ?? '').trim(),
    proxied: rec.proxied === true,
    ttl: Number.isInteger(rec.ttl) ? rec.ttl : 1,
    comment: typeof rec.comment === 'string' ? rec.comment : '',
    key: `${String(rec.name ?? '').toLowerCase()}|${String(rec.type ?? '').toUpperCase()}`,
  }));
}

// ---------- diff ----------------------------------------------------------

function diffFields(live, want) {
  const changes = [];
  if (live.content !== want.content) changes.push({ field: 'content', from: live.content, to: want.content });
  if (live.proxied !== want.proxied) changes.push({ field: 'proxied', from: live.proxied, to: want.proxied });
  if (live.ttl !== want.ttl) changes.push({ field: 'ttl', from: live.ttl, to: want.ttl });
  if (live.comment !== want.comment) changes.push({ field: 'comment', from: live.comment, to: want.comment });
  return changes;
}

function buildPlan({ prefix, desired, live, workerManaged = [], skipped = [], skippedKeys = new Set() }) {
  const ours = live.filter((rec) => rec.comment.startsWith(prefix));
  const theirs = live.filter((rec) => !rec.comment.startsWith(prefix));
  const desiredKeys = new Set(desired.map((rec) => rec.key));
  const plan = {
    creates: [],
    updates: [],
    unchanged: [],
    blocked: [],
    prunable: [],
    foreign: [],
    skipped: [],
    worker: [],
  };

  // Not ours: Cloudflare owns these, we only report what the zone looks like.
  for (const rec of workerManaged) plan.worker.push({ want: rec, live: live.find((l) => l.key === rec.key) ?? null });
  for (const rec of skipped) plan.skipped.push({ want: rec, live: live.find((l) => l.key === rec.key) ?? null });

  for (const want of desired) {
    const ownedMatch = ours.find((rec) => rec.key === want.key);
    if (ownedMatch) {
      const changes = diffFields(ownedMatch, want);
      if (changes.length === 0) plan.unchanged.push({ want, live: ownedMatch });
      else plan.updates.push({ want, live: ownedMatch, changes });
      continue;
    }
    const foreignMatch = theirs.find((rec) => rec.key === want.key);
    if (foreignMatch) plan.blocked.push({ want, live: foreignMatch });
    else plan.creates.push({ want });
  }

  for (const rec of ours) {
    if (desiredKeys.has(rec.key)) continue;
    // A name declared as not-ours is never prunable, even if a stray tagged record sits on it.
    if (skippedKeys.has(rec.key)) continue;
    plan.prunable.push({ live: rec });
  }
  plan.foreign = theirs.filter((rec) => !desiredKeys.has(rec.key) && !skippedKeys.has(rec.key));
  return plan;
}

// ---------- formatting ----------------------------------------------------

const ttlLabel = (ttl) => (ttl === 1 ? 'auto' : String(ttl));
const target = (rec) => `${rec.name} ${rec.type} -> ${rec.content}  proxied=${rec.proxied} ttl=${ttlLabel(rec.ttl)}`;
const quote = (value) => (value === '' ? '(no comment)' : `"${value}"`);

function printPlan({ zone, plan, specCount, liveCount, taggedCount, prefix, opts }) {
  out(`sc117.org DNS plan — ${opts.apply ? 'APPLY' : 'DRY RUN'}`);
  out(`  zone          ${zone}`);
  out(`  source        infra/dns.json (${specCount} record${specCount === 1 ? '' : 's'})`);
  out(`  live          ${liveCount} record${liveCount === 1 ? '' : 's'}, ${taggedCount} tagged "${prefix}"`);
  out('');

  out(`  + create      ${plan.creates.length}`);
  for (const { want } of plan.creates) {
    out(`      ${target(want)}`);
    out(`        comment: ${quote(want.comment)}`);
    if (want.why) out(`        why:     ${want.why}`);
  }

  out(`  ~ update      ${plan.updates.length}`);
  for (const { want, live, changes } of plan.updates) {
    out(`      ${target(want)}`);
    for (const change of changes) {
      out(`        ${change.field.padEnd(8)} ${quoteOrValue(change.field, change.from)} -> ${quoteOrValue(change.field, change.to)}`);
    }
  }

  out(`  = unchanged   ${plan.unchanged.length}`);
  for (const { want } of plan.unchanged) out(`      ${target(want)}`);

  out(`  ! blocked     ${plan.blocked.length}`);
  for (const { want, live } of plan.blocked) {
    out(`      ${target(want)}`);
    out(`        live record ${live.id} is untagged and will NOT be touched`);
    out(`        live comment: ${quote(live.comment)}`);
    out(`        wanted:       ${quote(want.comment)}`);
    out(`        adopt once by hand: cf dns records edit ${live.id} --body '{"comment":"${want.comment}"}'`);
  }

  out(`  - prune       ${plan.prunable.length}${opts.prune ? '' : '  (candidates only; pass --prune to allow deletion)'}`);
  for (const { live } of plan.prunable) {
    const verdict = opts.prune && opts.apply ? 'would delete' : opts.prune ? 'would delete (dry run)' : 'kept';
    out(`      ${target(live)}  [${verdict}]`);
  }

  const unmanaged = [...plan.worker, ...plan.skipped];
  out(`  · not ours    ${unmanaged.length + plan.foreign.length}  (never created, updated or deleted by this tool)`);
  for (const { want, live } of unmanaged) {
    const declared = `${want.name} ${want.type}`;
    const expected =
      want.content === null
        ? 'declared without a fixed target'
        : `declared -> ${want.content} proxied=${want.proxied} ttl=${ttlLabel(want.ttl)}`;
    if (!live) {
      out(`      ${declared}  [absent from the live zone; ${want.owner || 'Cloudflare-owned'}]`);
      out(`        expected: ${expected}`);
    } else {
      const changes = want.content === null ? [] : diffFields(live, { ...want, comment: live.comment });
      const match = changes.length === 0 ? 'live matches' : 'live differs (informational only)';
      out(`      ${target(live)}  [${match}; ${want.owner || 'Cloudflare-owned'}]`);
    }
    if (want.why) out(`        why:     ${want.why}`);
  }
  for (const rec of plan.foreign) out(`      ${target(rec)}  comment: ${quote(rec.comment)}`);

  out('');
  const deletes = opts.prune ? plan.prunable.length : 0;
  const changes = plan.creates.length + plan.updates.length + deletes;
  if (changes === 0 && plan.blocked.length === 0) {
    out('  result: nothing to do; live state already matches infra/dns.json for every managed record.');
  } else if (changes === 0) {    out(
      `  result: no managed changes; ${plan.blocked.length} untagged record(s) block adoption. ` +
        'Tag them once with the commands above, then re-run.',
    );
  } else {
    out(
      `  result: ${plan.creates.length} to create, ${plan.updates.length} to update, ${deletes} to delete, ` +
        `${plan.blocked.length} blocked, ${plan.unchanged.length} unchanged.`,
    );
  }

  if (!opts.apply) {
    out('  dry run: no API writes were made. Re-run with --apply to perform creates and updates.');
    if (deletes) out('  deletions also need --apply (--prune alone never writes).');
  }
  if (plan.blocked.length) {
    out('  note: untagged records are outside this tool; tag them once (commands above) or edit dns.json.');
  }
}

function quoteOrValue(field, value) {
  if (field === 'comment') return quote(value);
  if (field === 'ttl') return ttlLabel(value);
  return String(value);
}

// ---------- apply ---------------------------------------------------------

function applyPlan({ zone, plan, opts, prefix }) {
  const ops = [];
  for (const { want } of plan.creates) {
    ops.push({
      verb: 'create',
      label: `create ${want.name} ${want.type}`,
      args: [
        'dns',
        'records',
        'create',
        '-z',
        zone,
        '--body',
        JSON.stringify({
          name: want.name,
          type: want.type,
          content: want.content,
          proxied: want.proxied,
          ttl: want.ttl,
          comment: want.comment,
        }),
      ],
    });
  }
  for (const { want, live } of plan.updates) {
    ops.push({
      verb: 'update',
      label: `update ${want.name} ${want.type} (${live.id})`,
      args: [
        'dns',
        'records',
        'update',
        live.id,
        '-z',
        zone,
        '--body',
        JSON.stringify({
          name: want.name,
          type: want.type,
          content: want.content,
          proxied: want.proxied,
          ttl: want.ttl,
          comment: want.comment,
        }),
      ],
    });
  }
  if (opts.prune) {
    for (const { live } of plan.prunable) {
      ops.push({
        verb: 'delete',
        label: `delete ${live.name} ${live.type} (${live.id})`,
        args: ['dns', 'records', 'delete', live.id, '-z', zone],
      });
    }
  }

  if (ops.length === 0) {
    out('  apply: nothing to change.');
    return 0;
  }

  out('');
  out(`  apply: ${ops.length} operation${ops.length === 1 ? '' : 's'}`);
  let failures = 0;
  for (const op of ops) {
    const res = runCf(op.args);
    if (res.ok) {
      out(`    ok    ${op.label}`);
    } else {
      failures += 1;
      const detail = redact(res.stderr || res.stdout || 'no output').trim();
      out(`    FAIL  ${op.label}`);
      out(`          ${detail.split('\n').join('\n          ')}`);
    }
  }
  out('');
  if (failures) {
    out(`  apply finished with ${failures} failure${failures === 1 ? '' : 's'}.`);
    return 1;
  }
  out(`  apply finished: ${ops.length} operation${ops.length === 1 ? '' : 's'} succeeded.`);
  return 0;
}

// ---------- main ----------------------------------------------------------

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  out(HELP);
  process.exit(0);
}

const spec = loadSpec();
const zone = opts.zone || spec.zone || 'sc117.org';
const live = readLive(zone);
const plan = buildPlan({
  prefix: spec.prefix,
  desired: spec.desired,
  live,
  workerManaged: spec.workerManaged,
  skipped: spec.skipped,
  skippedKeys: spec.skippedKeys,
});

printPlan({
  zone,
  plan,
  specCount: spec.desired.length,
  liveCount: live.length,
  taggedCount: live.filter((rec) => rec.comment.startsWith(spec.prefix)).length,
  prefix: spec.prefix,
  opts,
});

if (!opts.apply) process.exit(0);
process.exit(applyPlan({ zone, plan, opts, prefix: spec.prefix }));
