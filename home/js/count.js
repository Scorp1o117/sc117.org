// The download counter and the bar that shows where the downloads went.
import { $, at, clamp, data, icon, iconUrl, ready, scene, still, t } from './lib.js';

// ---------- odometer: every digit is a wheel with its own inertia ----------
{
  const big = $('big'), text = big.textContent.trim(), wheels = [];
  let running = false, last = 0;
  const turn = (w) => (w.el.style.transform = `translateY(${-w.x}em)`);
  const spin = () => {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  };
  function frame(now) {
    const dt = Math.min(0.03, (now - last) / 1000);
    last = now;
    let live = false;
    for (const w of wheels) {
      if ((w.wait -= dt) <= 0) {
        w.v += ((w.to - w.x) * 16 - w.v * 7) * dt;
        w.x += w.v * dt;
      }
      if (Math.abs(w.to - w.x) + Math.abs(w.v) > 0.002) live = true;
      else w.x = w.to;
      turn(w);
    }
    if (live) requestAnimationFrame(frame);
    else running = false;
  }

  big.textContent = '';
  [...text].forEach((char, i) => {
    const cell = document.createElement('i');
    cell.setAttribute('aria-hidden', 'true');
    big.append(cell);
    if (char === ',') {
      cell.className = 'c';
      cell.textContent = char;
      return;
    }
    // three turns of 0 to 9; the wheel comes to rest in the last one
    const el = document.createElement('span');
    el.innerHTML = '<b>0</b><b>1</b><b>2</b><b>3</b><b>4</b><b>5</b><b>6</b><b>7</b><b>8</b><b>9</b>'.repeat(3);
    cell.append(el);
    const to = 20 + +char, w = { el, to, x: still ? to : (i % 4) * 2, v: 0, wait: i * 0.07 };
    wheels.push(w);
    turn(w);
    if (!still) cell.addEventListener('pointerenter', () => {
      if (w.x >= 15) w.x -= 10;
      w.v += 17;
      w.wait = 0;
      spin();
    });
  });
  if (!still) new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    spin();
  }, { threshold: 0.4 }).observe(big);
}

// ---------- where the downloads went ----------
{
  const COLOURS = ['#1f4fc4', '#3f78e6', '#33a6ee', '#4cc3ec', '#69e9c8'];
  const canvas = $('share'), total = data.total;
  const parts = data.share.map((s, i) => ({ ...s, colour: COLOURS[i], mark: `${s.icon}-${i < 2 ? 'white' : 'ink'}` }));
  parts.push({
    name: t('others', { n: data.models - parts.length }),
    downloads: total - parts.reduce((sum, p) => sum + p.downloads, 0),
    icon: 'huggingface', colour: '#c3d0e8', mark: 'huggingface-ink',
  });
  let sum = 0;
  for (const p of parts) {
    Object.assign(p, { x: sum / total, w: p.downloads / total, h: 0, v: 0 });
    sum += p.downloads;
  }
  let current = 0, shown = false, open = 0, speed = 0;

  const say = () => {
    const p = parts[current];
    const detail = t('share', { n: p.downloads.toLocaleString('en-US'), p: (p.w * 100).toFixed(1) });
    $('whon').textContent = p.name;
    $('whod').textContent = detail;
    $('whoi').src = iconUrl(`${p.icon}-color`);
    canvas.setAttribute('aria-valuenow', current + 1);
    canvas.setAttribute('aria-valuetext', `${p.name}, ${detail}`);
  };
  const s = scene(canvas, {
    enter() {
      shown = true;
    },
    step(dt) {
      const goal = shown ? 1 : 0;
      speed += ((goal - open) * 26 - speed * 9) * dt;
      open += speed * dt;
      let motion = Math.abs(goal - open) + Math.abs(speed);
      parts.forEach((p, i) => {
        const up = i === current ? 1 : 0;
        p.v += ((up - p.h) * 170 - p.v * 15) * dt;
        p.h += p.v * dt;
        motion += Math.abs(up - p.h) + Math.abs(p.v) * 0.1;
      });
      return motion > 0.004;
    },
    draw(ctx, W, H) {
      for (const p of parts) {
        const x = p.x * W * open, w = p.w * W * open - 3, h = H * (0.5 + 0.42 * p.h);
        if (w <= 0) continue;
        ctx.fillStyle = p.colour;
        ctx.beginPath();
        ctx.roundRect(x, H - h, w, h, Math.min(10, w / 2));
        ctx.fill();
        if (w <= 64) continue;
        const mark = icon(p.mark, () => s.paint());
        if (ready(mark)) ctx.drawImage(mark, x + 18, H - h + 16, 26, 26);
      }
    },
  });
  const select = (i) => {
    if (i === current) return;
    current = i;
    say();
    s.wake();
  };
  canvas.setAttribute('aria-valuemax', parts.length);
  canvas.onpointermove = canvas.onpointerdown = (e) => select(Math.max(0, parts.findLastIndex((p) => at(canvas, e)[0] / s.W >= p.x)));
  canvas.onkeydown = (e) => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    select(clamp(current + d, 0, parts.length - 1));
  };
  say();
}
