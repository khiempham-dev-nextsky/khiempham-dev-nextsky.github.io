// ===== Đom đóm: vẽ bằng sprite dựng sẵn (drawImage), chạy chung vòng rAF =====
import { addTask } from './loop.js';
const sprites = {};
function sprite(hue) {
  if (sprites[hue]) return sprites[hue];
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `hsla(${hue},100%,88%,1)`); g.addColorStop(.18, `hsla(${hue},100%,66%,.75)`); g.addColorStop(.45, `hsla(${hue},100%,55%,.18)`); g.addColorStop(1, `hsla(${hue},100%,50%,0)`);
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return (sprites[hue] = c);
}
export function fireflies(canvas, opts = {}) {
  const ctx = canvas.getContext('2d'); let w = 0, h = 0, flies = [], target = opts.count ?? 30, dirty = true;
  const dpr = Math.min(opts.dpr ?? 1.5, devicePixelRatio || 1);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ro = new ResizeObserver(() => { dirty = true; }); ro.observe(canvas);
  function size() { w = canvas.clientWidth; h = canvas.clientHeight; canvas.width = Math.max(1, w * dpr); canvas.height = Math.max(1, h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); dirty = false; }
  const spawn = () => ({ x: Math.random() * w, y: h * (.35 + Math.random() * .65), vx: (Math.random() - .5) * .25, vy: -(.05 + Math.random() * .25), r: (opts.big ? 10 : 7) + Math.random() * (opts.big ? 14 : 9), ph: Math.random() * 6.28, sp: .6 + Math.random() * 1.4, a: 0, s: sprite(Math.random() < (opts.teal ?? .15) ? 168 : 48) });
  const stop = addTask(() => {
    if (dirty) size(); if (!w || !h) return;
    ctx.clearRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter';
    while (flies.length < target) flies.push(spawn());
    for (let i = flies.length - 1; i >= 0; i--) {
      const f = flies[i];
      if (!reduced) { f.ph += .016 * f.sp; f.x += f.vx + Math.sin(f.ph * .7) * .3; f.y += f.vy + Math.cos(f.ph) * .15; }
      const out = i >= target; f.a += ((out ? 0 : 1) - f.a) * .02;
      if (out && f.a < .02 || f.y < -20 || f.x < -30 || f.x > w + 30) { flies.splice(i, 1); continue; }
      ctx.globalAlpha = (.4 + .6 * Math.sin(f.ph * 2.2) ** 2) * f.a;
      ctx.drawImage(f.s, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }
    ctx.globalAlpha = 1;
  });
  return { set count(n) { target = n; }, stop() { stop(); ro.disconnect(); } };
}
