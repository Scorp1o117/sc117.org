// The headline of the second scene goes through the same wipe as the mountain: the same words in
// the same font, set with fewer and fewer pixels. The real text stays in the page, transparent.

// how many pixels tall a character is at each level of the picture; 0 is plain text
const PIXELS = [0, 0, 30, 23, 18];

export function pixelTitle(title) {
  const lines = title.innerHTML.split(/<br\s*\/?>/);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const faces = {};
  let key = '';
  title.append(canvas);

  const surface = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.ceil(w), height: Math.ceil(h) });

  function plain(ctx, scale, weight, size, lineHeight) {
    ctx.fillStyle = '#fff';
    ctx.font = `${weight} ${size * scale}px RHR`;
    lines.forEach((line, i) => ctx.fillText(line, 0, (lineHeight * i + lineHeight / 2 + size * 0.37) * scale));
  }

  function build() {
    const size = parseFloat(getComputedStyle(title).fontSize);
    const w = title.offsetWidth, h = title.offsetHeight, d = Math.min(2, devicePixelRatio);
    const next = [w, h, d].join();
    if (next === key || !w) return;
    key = next;
    canvas.width = w * d;
    canvas.height = h * d;
    PIXELS.forEach((pixels, level) => {
      const face = (faces[level] = surface(w * d, h * d));
      const out = face.getContext('2d');
      if (!pixels) return plain(out, d, 500, size, h / lines.length);
      const dot = Math.max(1, Math.round((size * d) / Math.max(pixels, size < 60 ? 21 : 0)));
      const small = surface((w * d) / dot, (h * d) / dot);
      const read = small.getContext('2d', { willReadFrequently: true });
      plain(read, d / dot, pixels < 20 ? 400 : 500, size, h / lines.length);
      const { data } = read.getImageData(0, 0, small.width, small.height);
      const side = Math.max(1, Math.round(dot * (dot >= 9 ? 0.86 : 1)));
      out.fillStyle = '#fff';
      for (let y = 0; y < small.height; y++) {
        for (let x = 0; x < small.width; x++) {
          if (data[(y * small.width + x) * 4 + 3] > 118) out.fillRect(x * dot, y * dot, side, side);
        }
      }
    });
  }

  // the wipe runs along the same slanted line as in the picture behind
  function draw(from, to, wipe, picture) {
    if (!faces[from]) return;
    const w = canvas.width, h = canvas.height, d = w / title.offsetWidth;
    const a = title.getBoundingClientRect(), b = picture.getBoundingClientRect();
    const x = a.left - b.left, y = a.top - b.top;
    const edge = (row) => (wipe * (b.width + b.height * 0.65) - (b.height - (y + row)) * 0.65 - x) * d;
    const half = (face, side) => {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(side, 0);
      ctx.lineTo(edge(0), 0);
      ctx.lineTo(edge(h / d), h);
      ctx.lineTo(side, h);
      ctx.clip();
      ctx.drawImage(face, 0, 0);
      ctx.restore();
    };
    ctx.clearRect(0, 0, w, h);
    half(faces[to], -9000);
    half(faces[from], 9000);
  }
  return { build, draw };
}
