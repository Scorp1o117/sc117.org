import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { asleep, beside, CELL, follow, FRAMES, HALF, joy, next, outline, pick, pixel, place, pose, rest, roomAt, sinkAt, TALL, walk } from "../support/js/buddy.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const [zh, en] = (await Promise.all(["zh", "en"].map((l) => read(`support/i18n/${l}.json`)))).map((s) => JSON.parse(s).js.buddy);
// plays the events [milliseconds, type, detail] and lists the drawings up to `end`
function film(events, end, s = rest(0), from = 0) {
  const seen = [], queue = [...events];
  for (let now = from; now <= end; now += 10) {
    while (queue.length && queue[0][0] <= now) {
      const [, type, detail] = queue.shift();
      s = next(s, { type, now, ...detail });
    }
    s = next(s, { type: "tick", now, rand: 0.5 });
    const { frame } = pose(s, now);
    if (seen.at(-1) !== frame) seen.push(frame);
  }
  return { seen, s };
}

test("a drawn pixel is always a whole number of device pixels, near the size it should have", () => {
  for (const ratio of [1, 1.25, 1.5, 1.75, 2, 2.5, 2.625, 3, 3.5]) for (const phone of [false, true]) {
    const k = pixel(ratio, phone);
    assert.ok(Number.isInteger(k) && k >= 1);
    if (!phone) assert.ok(k / ratio >= 1.5 && k / ratio <= 2, `${ratio}: ${k / ratio}`);
    if (phone && ratio >= 2) assert.ok(k / ratio >= 1.3 && k / ratio <= 1.6, `${ratio}: ${k / ratio}`);
  }
});

test("every event has its drawings", () => {
  const cases = {
    hello: ["wave1", "wave4"], again: ["wave1"], lang: ["wave1", "wave4"], back: ["wave1"], range: ["think"], pay: ["heart", "bow"], kofiFailed: ["think"],
    copied: ["thumb"], copyFailed: ["think"], thanks: ["bow"], write: ["write"], sent: ["jump1", "jump2", "jump3", "jump4", "heart"], sendFailed: ["think"],
  };
  for (const [type, frames] of Object.entries(cases)) {
    const { seen } = film([[100, type]], 5000);
    for (const frame of frames) assert.ok(seen.includes(frame), `${type}: ${seen}`);
    assert.ok(["idle", "half", "blink"].includes(seen.at(-1)), `${type} comes to an end`);
  }
  assert.deepEqual(film([[100, "way", { way: "kofi", dir: "right" }]], 1500).seen, ["idle", "lookR", "thumb"]);
  assert.deepEqual(film([[100, "amount", { value: 5 }]], 1000).seen.slice(0, 4), ["idle", "chip1", "chip2", "chip3"]);
  assert.equal(pose(next(rest(0), { type: "point", dir: "right", now: 1 }), 2).flip, true);
  assert.equal(pose(next(rest(0), { type: "point", dir: "left", now: 1 }), 2).flip, false);
});

test("a larger amount is held up longer and higher, a small one is just as happy", () => {
  let last = { hold: 0, hop: 0, hops: 0 };
  for (const value of [1, 5, 20, 50, 200, 1000, 30000]) {
    const now = joy(value);
    for (const key of ["hold", "hop", "hops"]) assert.ok(now[key] >= last[key], `${value} ${key}`);
    assert.ok(now.hops >= 1 && now.hop >= 7 && now.hold <= 2200);
    last = now;
  }
  const faces = (value) => [...new Set(film([[0, "amount", { value }]], 5000).seen.filter((f) => f.startsWith("chip")))].sort();
  assert.deepEqual(faces(1), faces(30000));
});

test("dragging comes before touching, then paying, then the rest", () => {
  const at = (events, now) => pose(film(events, now).s, now).frame;
  assert.equal(at([[0, "pay"], [200, "thanks"]], 400), "heart");
  assert.equal(at([[0, "thanks"], [200, "pay"]], 400), "heart");
  assert.equal(at([[0, "poke"], [200, "pay"]], 400), "wink");
  assert.equal(at([[0, "pay"], [200, "poke"]], 400), "wink");
  assert.match(at([[0, "poke"], [200, "grab"], [250, "pay"], [260, "poke"]], 400), /^drag[12]$/);
  assert.equal(at([[0, "grab"], [200, "drop"], [250, "pay"]], 400), "drag3");
  assert.equal(at([[0, "grab"], [200, "drop"], [400, "landed", { hard: true }], [500, "pay"]], 700), "drag4");
  assert.equal(at([[0, "pay"], [100, "float"]], 200), "heart");
});

test("let go, it falls, lands, is dizzy for a second and gets up", () => {
  const { seen } = film([[0, "grab"], [1000, "drop"], [1400, "landed", { hard: true }]], 3000);
  assert.ok(seen.indexOf("drag3") > 0 && seen.indexOf("drag4") === seen.indexOf("drag3") + 1);
  assert.ok(!film([[0, "grab"], [100, "drop"], [120, "landed", { hard: false }]], 1000).seen.includes("drag4"), "not from a hand's breadth");
});

test("touching goes round without a repeat; five quick ones are too many, and it forgets after a while", () => {
  const one = [0, 1, 2, 3, 4].map((i) => film(Array.from({ length: i + 1 }, (_, k) => [k * 4000, "poke"]), i * 4000 + 300).s.clip.steps[0][0]);
  assert.deepEqual(one, ["wink", "heart", "jump1", "wave1", "wink"]);
  const five = Array.from({ length: 5 }, (_, i) => [i * 200, "poke"]);
  assert.deepEqual(film(five, 2000).seen.slice(-2), ["startle", "pout"]);
  assert.equal(film([...five, [2500, "poke"]], 2700).seen.at(-1), "poutAway");
  assert.notEqual(film([...five, [2500, "poke"], [9000, "poke"]], 9100).seen.at(-1), "poutAway");
});

test("it falls asleep after 25 seconds, and any sign of life wakes it", () => {
  const { seen, s } = film([], 34000);
  assert.deepEqual([...new Set(seen.filter((f) => f.startsWith("sleep")))], ["sleep1", "sleep2", "sleep3", "sleep4"]);
  assert.ok(!film([], 24900).seen.includes("sleep1"));
  assert.ok(asleep(s, 34000));
  assert.equal(film([[34010, "stir"]], 34100, s, 34010).seen.at(-1), "startle");
  // startled first, then what it was woken for
  assert.deepEqual(film([[34010, "copied"]], 34700, s, 34010).seen, ["startle", "thumb"]);
  assert.deepEqual(film([[34010, "back"]], 34100, s, 34010).seen, ["wave1"]);
  assert.ok(!film([[10, "watch", { dir: "right" }]], 60000).seen.includes("sleep1"), "not beside someone who is paying");
});

test("at rest it breathes and blinks, and says when it needs the next picture", () => {
  let s = rest(0);
  const ups = new Set();
  let now = 0, count = 0;
  while (now < 20000) {
    s = next(s, { type: "tick", now });
    const p = pose(s, now);
    assert.ok(p.until > now, `${now}`);
    ups.add(p.up);
    now = p.until;
    if (++count > 60) assert.fail("asks far too often");
  }
  assert.deepEqual([...ups].sort(), [0, 1]);
  assert.ok(film([], 9000).seen.includes("blink"));
  assert.equal(pose(rest(0), 1500, { still: true }).up, 0);
});

test("it walks up, slows down and stops there, without swinging past or shaking", () => {
  for (const goal of [900, 37, 480.4]) for (const dt of [1 / 144, 1 / 60, 1 / 25]) {
    let b = { x: 480, v: 0 }, fast = 0, n = 0;
    const dir = Math.sign(goal - 480);
    while (b.x !== goal && n++ < 4000) {
      const to = walk(b, goal, dt);
      assert.ok((to.x - b.x) * dir >= 0, "never backwards");
      assert.ok((goal - to.x) * dir >= 0, "never past");
      fast = Math.max(fast, Math.abs(to.v));
      b = to;
    }
    assert.equal(b.x, goal);
    assert.equal(b.v, 0);
    assert.ok(fast <= 360);
    assert.ok(n * dt < 4, `${n * dt} s`);
  }
  assert.ok(Math.abs(walk({ x: 0, v: 0 }, 500, 1 / 60).v) < 20, "speeds up gently");
});

test("a pointer nearby does not move it", () => {
  assert.equal(follow(500, 690, false), null);
  assert.equal(follow(500, 310, false), null);
  assert.equal(follow(500, 900, false), 790);
  assert.equal(follow(500, 100, false), 210);
  assert.equal(follow(500, 650, true), 540, "under way it comes closer than it would have to start for");
  assert.equal(follow(500, 612, true), null);
});

const view = { w: 1440, h: 900, half: HALF * 2, tall: TALL * 2 };
const covers = (x, sink, [l, t, r, b], v) => x + v.half > l && x - v.half < r && v.h - v.tall + sink < b && v.h > t && sink < v.tall;

test("it stands where nothing is under it, and ducks when there is no such place", () => {
  const button = [900, 800, 1300, 860];
  assert.equal(place(300, [button], view).x, 300);
  const by = place(1000, [button], view);
  assert.ok(by.sink === 0 && !covers(by.x, by.sink, button, view));
  assert.ok(Math.abs(by.x - 1000) < 200, "the nearer side");
  // a phone with a button across the whole width
  const phone = { w: 360, h: 640, half: HALF * 1.5, tall: TALL * 1.5 }, wide = [20, 520, 340, 580];
  const low = place(320, [wide], phone);
  assert.ok(low.sink > 0 && !covers(low.x, low.sink, wide, phone));
  assert.ok(sinkAt(180, [[0, 560, 360, 636]], phone) > phone.tall, "nothing to see is better than a tuft of hair");
  // at random: whatever is there, it is never in front of it
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 400; i++) {
    const boxes = Array.from({ length: 1 + Math.floor(random() * 9) }, () => {
      const l = random() * 1300, t = random() * 860;
      return [l, t, l + 20 + random() * 500, t + 20 + random() * 200];
    });
    const spot = place(random() * 1440, boxes, view);
    for (const box of boxes) assert.ok(!covers(spot.x, spot.sink, box, view), JSON.stringify([spot, box]));
  }
});

test("it hops no higher than there is room", () => {
  assert.equal(roomAt(500, [[400, 600, 600, 700]], view), 900 - 162 - 700 - 6);
  assert.equal(roomAt(500, [], view), 900 - 162);
});

test("a bubble stays in the window and off everything that matters", () => {
  const box = [1300, 740, 1424, 900], size = [220, 34];
  const up = beside(box, size, [], view);
  assert.ok(up.side === "up" && up.x + 220 <= 1440 && up.y >= 0);
  const left = beside(box, size, [[1100, 640, 1440, 730]], view);
  assert.equal(left.side, "left");
  assert.equal(beside(box, size, [[0, 600, 1440, 900]], view), null, "no room, no bubble");
});

test("the outline is exactly what is painted, less what belongs to the page", () => {
  const solid = new Uint8Array(CELL[0] * CELL[1]);
  for (const [x, y] of [[3, 0], [4, 0], [5, 0], [9, 0]]) solid[y * CELL[0] + x] = 255;
  assert.equal(outline(solid), "M3 0h3v1h-3zM9 0h1v1h-1z");
  assert.equal(outline(solid, { flip: true }), "M62 0h1v1h-1zM66 0h3v1h-3z");
  assert.equal(outline(solid, { holes: [[4, 0, 5, 1]] }), "M3 0h1v1h-1zM5 0h1v1h-1zM9 0h1v1h-1z");
});

test("its lines are short, there are enough of them, and none comes twice in a row", () => {
  assert.deepEqual(Object.keys(zh), Object.keys(en));
  for (const [topic, lines] of Object.entries(zh)) {
    assert.equal(lines.length, en[topic].length);
    if (topic !== "hide") assert.ok(lines.length >= 2, topic);
    for (const line of lines) assert.ok(line.match(/\p{Script=Han}/gu).length <= 14, line);
  }
  for (const line of Object.values(en).flat()) assert.ok(line.length <= 30, line);
  let last = "";
  for (let i = 0; i < 200; i++) {
    const line = pick(zh.chip, last, (i * 0.37) % 1);
    assert.notEqual(line, last);
    last = line;
  }
  // it never minds how much, or whether at all
  assert.doesNotMatch(JSON.stringify(zh), /难过|失望|别走|不要走|舍不得|才这么|太少|多一点|再多|付款吧|快付|打赏/);
  assert.doesNotMatch(JSON.stringify(en), /\bsad\b|don't go|only that|more money|please pay|disappoint/i);
});

test("the drawings and the code of 117 are loaded later, and only on this page", async () => {
  const [html, main, js] = await Promise.all([read("public/support/index.html"), read("public/assets/support/support.js"), read("public/assets/support/buddy.js")]);
  assert.match(html, /<button[^>]* id="buddy-toggle"[^>]* data-js="\.\.\/assets\/support\/buddy\.js\?v=\w+" data-sprite="\.\.\/assets\/support\/117-sprite\.png\?v=\w+"/);
  assert.doesNotMatch(html, /<(?:script|link|img)[^>]*(?:buddy|117-sprite)/);
  assert.ok(!main.includes("poutAway") && js.includes("poutAway"), "not part of the page's own script");
  assert.doesNotMatch(js, /https?:\/\/|innerHTML|localhost|127\.0\.0\.1/);
  for (const page of ["public/zh/index.html", "public/en/index.html"]) assert.doesNotMatch(await read(page), /buddy|117-sprite/);
  const png = await readFile(new URL("../public/assets/support/117-sprite.png", import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [8 * CELL[0], (FRAMES.length / 8) * CELL[1]]);
});
