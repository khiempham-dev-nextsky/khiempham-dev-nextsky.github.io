// ===== Tủ Truyện Giấy — trình đọc truyện pop-up =====
import { AudioEngine } from './audio.js';
import { fireflies } from './fireflies.js';
import { createLeaf, ease } from './flip.js';
import { addTask, nextFrame } from './loop.js';
import { makeSfx } from './sfx.js';
import { guide } from './mascot.js';
import { track } from './track.js';
import { mountRating, ratingLabel, viewLabel } from './ratings.js?v=shelf-layout';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const PREF_KEY = 'tu-truyen-giay.prefs.v1', DONE_KEY = 'tu-truyen-giay.done.v1';
const prefs = Object.assign({ voiceVol: 1, musicVol: .55, musicOn: true, sfx: true, auto: true, fs: 1 }, (() => { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; } })());
const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch {} };
// Tiến độ lưu trên máy (0..3), không liên quan tới đánh giá công khai.
const done = (() => { try { return JSON.parse(localStorage.getItem(DONE_KEY)) || {}; } catch { return {}; } })();
const setProgress = (id, n) => { if ((done[id] || 0) >= n) return; done[id] = n; try { localStorage.setItem(DONE_KEY, JSON.stringify(done)); } catch {} };
const audio = new AudioEngine(prefs);
const sfx = makeSfx(audio);
const libGuide = guide($('#libGuide')), gateGuide = guide($('#gate .guide'));
const mobileQ = matchMedia('(max-width:860px), (max-aspect-ratio:1/1)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sky = fireflies($('#sky'), { count: 14, teal: .1, dpr: 1 });
const idle = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 600 }) : f => setTimeout(f, 120);

let story = null, base = '', idx = -1, reading = false, words = [], lastK = -1, artFx = null, autoTimer = 0;
let flip = null, liveStory = null, liveRoot = null;
const N = () => story.pages.length;
const url = p => base + p;
const isSingle = () => mobileQ.matches;
const L = $('#leftHalf'), R = $('#rightHalf'), S = $('#single'), host = $('#flipHost');

/* ---------- Library ---------- */
// dựng DOM bằng hàm nhỏ: h(tag, props, ...children) — không dùng innerHTML cho dữ liệu truyện
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k === 'class') el.className = v; else if (k === 'dataset') Object.assign(el.dataset, v); else el.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null) el.append(c);
  return el;
}
const ico = n => h('i', {}, iconEl(n));
const progressLabel = n => n >= 3 ? 'Đã đọc' : n > 0 ? 'Đang đọc' : '';
const publicRatings = new Map();
const bases = new Map(); // id truyện -> thư mục media (có version), lấy từ /api/stories
const credits = new Map(); // id truyện -> biệt danh người gợi ý chủ đề
const episodes = new Map(); // id truyện -> metadata tập đang hiện trên kệ
const nextEpisodes = new Map(); // chỉ nối đến đúng Tập N+1 đang hiện
const creditHTML = () => { const c = credits.get(story.id) || []; return c.length ? `<p class="credit">${icon('star')} Ý tưởng của ${c.map(esc).join(', ')}</p>` : ''; };
function collectShelf(stories) {
  const entries = [], groups = new Map();
  for (const s of stories) {
    bases.set(s.id, s.base); credits.set(s.id, s.credits || []); publicRatings.set(s.id, s.rating);
    if (!s.series) { entries.push({ story: s }); continue; }
    episodes.set(s.id, s.series);
    let group = groups.get(s.series.id);
    if (!group) {
      group = { id: s.series.id, title: s.series.title, items: [] };
      groups.set(group.id, group);
      entries.push({ group }); // Bộ giữ vị trí của tập đầu tiên theo thứ tự kệ do admin đặt.
    }
    group.items.push(s);
  }
  for (const { items } of groups.values()) {
    items.sort((a, b) => a.series.episode - b.series.episode);
    for (let k = 1; k < items.length; k++) {
      const previous = items[k - 1], next = items[k];
      if (next.series.episode === previous.series.episode + 1) nextEpisodes.set(previous.id, next);
    }
  }
  return entries;
}
function readFromShelf(id) { sfx.pop(); audio.unlock(); location.hash = `#/${id}/0`; }
const stat = (iconName, full, compact) => [ico(iconName), h('span', { class: 'stat-full' }, full),
  h('span', { class: 'stat-compact', 'aria-hidden': 'true' }, compact)];
const ratingStat = rating => stat('star', ratingLabel(rating), ratingLabel(rating, true));

function shelfCard({ story: s, group }, index) {
  const title = group ? group.title : s.title;
  const img = h('img', { src: group ? group.items[0].cover : s.cover, alt: '', ...(index < 2 ? { fetchpriority: 'high' } : { loading: 'lazy' }) });
  const key = group ? `series-${group.id}` : `story-${s.id}`;
  const attrs = group ? { href: `/bo-truyen/${encodeURIComponent(group.id)}`, dataset: { series: group.id } } : { type: 'button', dataset: { story: s.id } };
  const views = group ? group.items.reduce((n, item) => n + (item.views ?? 0), 0) : s.views;
  const meta = group
    ? h('span', { class: 'series-label' }, `Bộ truyện dài · ${group.items.length} tập`)
    : [h('span', {}, ico('book'), `${s.pages} chương`), h('span', {}, ico('clock'), `${Math.max(1, Math.round(s.minutes))} phút`)];
  const card = h(group ? 'a' : 'button', { class: 'card', 'aria-labelledby': `ttl-${key}`,
    'aria-describedby': `meta-${key} stats-${key}`, ...attrs },
    h('span', { class: 'cv', 'aria-hidden': 'true' }, img, h('span', { class: 'ttl' }, title)),
    h('h2', { id: `ttl-${key}` }, title),
    h('span', { class: 'meta', id: `meta-${key}` }, meta),
    h('span', { class: 'card-status', id: `stats-${key}` },
      h('span', { class: 'card-views' }, stat('eye', viewLabel(views), viewLabel(views, true))),
      group ? null : h('span', { 'data-public-rating': '' }, ratingStat(s.rating)),
      group ? null : h('span', { class: 'reading-progress', 'data-progress': '' }, progressLabel(done[s.id]))));
  if (!group) card.onclick = () => readFromShelf(s.id);
  return card;
}
async function loadLibrary() {
  const lib = await (await fetch('/api/stories')).json();
  const cards = collectShelf(lib.stories).map(shelfCard);
  $('#shelf').replaceChildren(...cards);
  $('#shelfEmpty').hidden = cards.length > 0;
}

function refreshShelfProgress(id, value) {
  setProgress(id, value);
  const label = $(`#shelf [data-story="${CSS.escape(id)}"] [data-progress]`);
  if (label) label.textContent = progressLabel(done[id]);
}
function refreshShelfRating(id, rating) {
  publicRatings.set(id, { count: rating.count, total: rating.total });
  $(`#shelf [data-story="${CSS.escape(id)}"] [data-public-rating]`)?.replaceChildren(...ratingStat(rating));
}

/* ---------- Story loading ---------- */
const imgCache = new Map();
function preloadImg(src) {
  if (!imgCache.has(src)) imgCache.set(src, new Promise(r => { const i = new Image(); i.src = src; (i.decode ? i.decode() : new Promise(ok => { i.onload = ok; })).catch(() => {}).then(() => r(i)); }));
  return imgCache.get(src);
}
const castImage = () => story.series ? (story.castImage === 'images/characters-thumb.webp' ? story.castImage : null) : 'images/characters-thumb.webp';
async function openStory(id, at = 0) {
  if (story?.id === id) { showStatic(at - 1); landed(false); return; }
  $('#loader').hidden = false; $('#ldText').textContent = 'Đang mở sách…'; $('#ldBar').style.width = '10%';
  if (!bases.has(id)) throw new Error(`không có truyện ${id}`);
  const nextBase = bases.get(id);
  const response = await fetch(nextBase + 'story.json');
  if (!response.ok) throw new Error(`Không mở được truyện ${id} (${response.status})`);
  const nextStory = await response.json();
  if (openingId !== id) return;
  base = nextBase; story = nextStory;
  track.open(id);
  refreshShelfProgress(id, 1);
  cache.clear(); prepared = {};
  document.title = `${story.title} · Tủ Truyện Giấy`;
  // giải mã trước toàn bộ ảnh minh hoạ (nhỏ, ~1.4MB) để không bao giờ decode giữa lúc lật
  const all = [story.cover.image, ...story.pages.map(p => p.image), story.ending.image, story.fg, castImage(), ...Object.values(story.layersOn ? story.layers || {} : {}).flatMap(l => [l.plate, ...(l.pieces || []).map(p => p.src)])].filter(Boolean);
  let done = 0;
  await Promise.all([...all.map(p => preloadImg(url(p)).then(() => { if (openingId === id) $('#ldBar').style.width = `${10 + (++done / all.length) * 85}%`; })), document.fonts?.ready]);
  if (openingId !== id) return;
  $('#loader').hidden = true;
  setReaderView(true);
  buildDots(); buildToc();
  showStatic(at - 1); landed(false);
  if (!audio.ready) showGate();
}
function preloadAround(i) {
  const p = story.pages[i + 1]; if (p) fetch(url(p.audio)).catch(() => {});
}

/* ---------- Rendering ---------- */
const moodOf = i => i < 0 ? 'night' : i >= N() ? 'night' : story.pages[i].mood;
function sceneHTML(src, alt) { // tranh phẳng, hoặc cảnh pop-up nhiều lớp nếu story.layers có tranh này
  const L = story.layersOn ? story.layers?.[src] : null; // lớp pop-up: thử nghiệm, tắt mặc định
  if (!L || !L.pieces?.length) return { layered: false, html: `<div class="par bgw"><img class="bg" src="${url(src)}" alt="${alt}" decoding="async"></div>` };
  const scene = inner => `<div class="scene" style="--ar:${L.ar}">${inner}</div>`;
  let html = `<div class="par bgw">${scene(`<img class="bg" src="${url(L.plate)}" alt="${alt}" decoding="async">`)}</div>`;
  for (const pc of L.pieces) html += `<div class="par lay" data-d="${pc.depth}">${scene(`<div class="piece" style="left:${pc.x}%;top:${pc.y}%;width:${pc.w}%;--dl:${pc.delay || 0}s"><i class="gsh"></i><div class="fold"><div class="mo m-${pc.motion || 'bob'}" style="--ph:${(pc.x * 0.07).toFixed(2)}s"><img src="${url(pc.src)}" alt="" decoding="async"></div></div></div>`)}</div>`;
  return { layered: true, html };
}
function artHTML(i, extra = '') {
  const src = i < 0 ? story.cover.image : i >= N() ? story.ending.image : story.pages[i].image;
  const fg = story.fg && i >= 0 && i < N() ? `<img class="fg" src="${url(story.fg)}" alt="">` : '';
  const alt = i >= 0 && i < N() ? `Minh hoạ: ${esc(story.pages[i].title)}` : `Bìa truyện ${esc(story.title)}`;
  const sc = sceneHTML(src, alt);
  return `<div class="art ${moodOf(i)}${sc.layered ? ' layered' : ''}">${sc.html}${fg ? `<div class="par fgw">${fg}</div>` : ''}${extra}</div>`;
}
function caption(i) { const p = story.pages[i]; return `<div class="caption"><span><b>${esc(p.chapter)}</b> · ${esc(p.title)}</span><span>${i + 1} / ${N()}</span></div>`; }
function storyHTML(i) {
  const p = story.pages[i]; let k = 0;
  const body = p.segments.map((seg, g) => {
    const v = story.voices[seg.v]; const isLine = seg.v !== 'narrator';
    const ws = p.words.filter(w => w.g === g).map(w => `<span class="w" data-k="${k++}">${esc(w.w)}</span>`).join(' ');
    return isLine ? `<p class="seg line" data-g="${g}" style="--sc:var(--c-${seg.v})"><span class="who">${esc(v.name)}</span><span class="q">${ws}</span></p>`
                  : `<p class="seg" data-g="${g}">${ws}</p>`;
  }).join('');
  return `<div class="txt"><div class="chap">${esc(p.chapter)}</div><h2>${esc(p.title)}</h2><div class="story">${body}</div></div><div class="folio">— ${i + 1} —</div>`;
}
function castHTML() {
  const used = new Set(story.pages.flatMap(p => p.segments.map(s => s.v)));
  return [...used].filter(v => v !== 'narrator').map(v => `<span style="--sc:var(--c-${v})">${esc(story.voices[v].name)}</span>`).join('');
}
function coverLeft() {
  const ep = episodes.get(story.id);
  const recap = isSingle() && ep && story.previously ? `<p class="cover-recap">${esc(story.previously)}</p>` : '';
  return `<div class="coverpage">${artHTML(-1, `<div class="cover-title"><small>${ep ? `TẬP ${ep.episode}` : esc(story.badge || 'TRUYỆN POP-UP')}</small><h1>${esc(story.title)}</h1>${recap}</div>`)}</div>`;
}
function coverRight() {
  const mins = Math.round(story.pages.reduce((a, p) => a + p.duration, 0) / 6) / 10;
  const recap = episodes.has(story.id) && story.previously ? `<p class="previously">${esc(story.previously)}</p>` : '';
  const sheet = castImage();
  return `<div class="intro"><p class="eyebrow" style="color:var(--accent)">${N()} CHƯƠNG · ~${mins} PHÚT NGHE</p><h2>${esc(story.title)}</h2><p>${esc(story.tagline)}</p>${recap}${creditHTML()}
    <div class="cast">${castHTML()}</div>${sheet ? `<img src="${url(sheet)}" alt="Bảng nhân vật">` : ''}
    <div class="btnrow"><button class="btn" data-act="begin"><i data-i="play"></i> Nghe từ đầu</button><button class="btn alt" data-act="toc"><i data-i="list"></i> Mục lục</button></div></div>`;
}
function endLeft() { return `<div class="coverpage">${artHTML(N(), `<div class="the-end"><div><div class="reward"><i>${icon('star')}</i><i>${icon('star')}</i><i>${icon('star')}</i></div><b>Hết</b></div></div>`)}</div>`; }
function endRight() {
  const next = nextEpisodes.get(story.id);
  const continueBtn = next ? `<button class="btn" data-act="next-episode"><i data-i="play"></i> Đọc tiếp Tập ${next.series.episode}</button>` : '';
  const ep = episodes.get(story.id);
  const seriesLink = ep ? `<a class="end-series-link" href="/bo-truyen/${encodeURIComponent(ep.id)}">Xem các tập trong bộ</a>` : '';
  return `<div class="intro end-intro"><p class="eyebrow" style="color:var(--accent)">BÉ GIỎI LẮM!</p><h2>Bé đã nghe hết truyện rồi!</h2><p>${esc(story.ending.message)}</p>${creditHTML()}
    <div class="btnrow">${continueBtn}<button class="btn yellow" data-act="rate" aria-label="Đánh giá truyện" aria-haspopup="dialog"><i data-i="star"></i> Đánh giá</button><button class="btn alt" data-act="restart"><i data-i="replay"></i> Nghe lại</button><button class="btn alt" data-act="home"><i data-i="home"></i> Chọn truyện khác</button></div>
    ${seriesLink}<p style="font-size:.8em">${esc(story.author || '')}</p></div>`;
}
function leftHTML(i) { return i < 0 ? coverLeft() : i >= N() ? endLeft() : artHTML(i) + caption(i); }
function rightHTML(i) { return i < 0 ? coverRight() : i >= N() ? endRight() : storyHTML(i); }
function singleHTML(i) {
  if (i < 0) return coverLeft() + `<div class="btnrow" style="position:absolute;left:0;right:0;bottom:22px;justify-content:center;z-index:7"><button class="btn" data-act="begin"><i data-i="play"></i> Nghe từ đầu</button><button class="btn alt" style="background:var(--paper)" data-act="toc"><i data-i="list"></i></button></div>`;
  if (i >= N()) return `${(() => { const sc = sceneHTML(story.ending.image, ''); return `<div class="art night${sc.layered ? ' layered' : ''}">${sc.html}`; })()}<div class="the-end"><div><div class="reward"><i>${icon('star')}</i><i>${icon('star')}</i><i>${icon('star')}</i></div><b>Hết</b></div></div></div>` + `<div class="txt">${endRight()}</div>`;
  return artHTML(i) + storyHTML(i);
}
/* ---------- Page elements (dựng sẵn, cache, ảnh đã decode) ---------- */
const cache = new Map();
function pageEl(kind, i) {
  const key = `${kind}:${i}`; let el = cache.get(key); if (el) return el;
  el = document.createElement('div'); el.className = `pg pg-${kind}`;
  el.innerHTML = kind === 'left' ? leftHTML(i) : kind === 'right' ? rightHTML(i) : kind === 'single' ? singleHTML(i) : '';
  paintIcons(el);
  el._ready = Promise.all([...el.querySelectorAll('img')].map(im => im.decode ? im.decode().catch(() => {}) : 0));
  cache.set(key, el); return el;
}
function showStatic(i) {
  idx = Math.max(-1, Math.min(N(), i));
  if (isSingle()) S.replaceChildren(pageEl('single', idx)); else { L.replaceChildren(pageEl('left', idx)); R.replaceChildren(pageEl('right', idx)); }
}
const dims = () => { const r = (isSingle() ? S : R).getBoundingClientRect(); return { w: r.width, h: r.height }; };

/* ---------- Page turn controller ---------- */
let prepared = {};
function leafSpec(dir) {
  const j = idx + dir, single = isSingle();
  if (single) return { j, single, front: pageEl('single', dir > 0 ? idx : j), back: pageEl('blank', 0), left: 0, under: dir > 0 ? ['single', j] : null, after: dir > 0 ? null : ['single', j] };
  return { j, single, front: pageEl('right', dir > 0 ? idx : j), back: pageEl('left', dir > 0 ? j : idx), left: dims().w, under: dir > 0 ? ['right', j] : ['left', j], after: dir > 0 ? ['left', j] : ['right', j] };
}
// Dựng sẵn leaf cho lần lật tới/lùi khi rảnh -> lúc bấm không phải clone DOM
function prepare() {
  if (!story || flip) return;
  emptyTrash();
  for (const dir of [1, -1]) {
    const j = idx + dir; if (j < -1 || j > N()) continue;
    const key = keyFor(dir);
    if (prepared[dir]?.key === key) continue;
    prepared[dir]?.leaf.destroy();
    const spec = leafSpec(dir), { w, h } = dims();
    const leaf = createLeaf(host, { front: spec.front, back: spec.back, w, h, left: spec.left, K: spec.single ? 10 : 16 });
    leaf.pose(dir > 0 ? 0 : endP()); if (spec.single && dir < 0) leaf.el.style.visibility = 'hidden';
    prepared[dir] = { key, leaf, spec };
  }
}
function dropPrepared() { for (const k in prepared) prepared[k]?.leaf.destroy(); prepared = {}; emptyTrash(); }
async function beginTurn(dir) {
  const j = idx + dir; if (!story || flip || j < -1 || j > N()) return null;
  clearTimeout(autoTimer); resetLive(); lastK = -1;
  const key = keyFor(dir);
  let pre = prepared[dir]?.key === key ? prepared[dir] : null;
  if (pre) delete prepared[dir];
  const spec = pre ? pre.spec : leafSpec(dir);
  await Promise.all([spec.front._ready, spec.back._ready, spec.under && pageEl(...spec.under)._ready, spec.after && pageEl(...spec.after)._ready]);
  if (flip) { pre?.leaf.destroy(); return null; }
  let leaf = pre?.leaf;
  if (!leaf) { const { w, h } = dims(); leaf = createLeaf(host, { front: spec.front, back: spec.back, w, h, left: spec.left, K: spec.single ? 10 : 16 }); }
  const p = dir > 0 ? 0 : endP(); leaf.pose(p);
  flip = { dir, j, spec, leaf, p, target: p, anim: null, drag: false, wasPlaying: !audio.narr.paused };
  // cùng một khung hình: hiện leaf (giống hệt trang đang thấy) rồi mới thay trang bên dưới -> không nháy
  for (const k in prepared) prepared[k].leaf.el.style.visibility = 'hidden';
  leaf.el.style.visibility = 'visible';
  if (spec.under) (spec.under[0] === 'left' ? L : spec.under[0] === 'right' ? R : S).replaceChildren(pageEl(...spec.under));
  document.body.classList.add('turning');
  artFx?.stop(); artFx = null;
  updateCast();
  return flip;
}
function updateCast() {
  if (!flip) return;
  const { w } = flip.leaf, tip = flip.leaf.tip, cr = $('#castR'), cl = $('#castL');
  if (flip.spec.single) { cr.style.transform = `translate3d(${Math.max(0, tip)}px,0,0)`; cr.style.opacity = tip > 0 ? (.75 * (1 - tip / w)).toFixed(3) : (.75 * Math.max(0, 1 + tip / w)).toFixed(3); return; }
  cr.style.transform = `translate3d(${tip}px,0,0)`; cr.style.opacity = tip > 0 ? (.75 * (1 - tip / w)).toFixed(3) : 0;
  cl.style.transform = `translate3d(${tip}px,0,0)`; cl.style.opacity = tip < 0 ? (.75 * (1 + tip / w)).toFixed(3) : 0;
}
function animateTo(target, dur, fn, cb) { flip.anim = { p0: flip.p, target, t0: performance.now(), dur: Math.max(1, dur), fn, cb }; flip.drag = false; }
addTask(() => {
  if (!flip) return;
  if (flip.anim) {
    const a = flip.anim, k = Math.min(1, (performance.now() - a.t0) / a.dur);
    flip.p = a.p0 + (a.target - a.p0) * a.fn(k);
    if (k >= 1) { flip.anim = null; flip.leaf.pose(flip.p); updateCast(); a.cb(); return; }
  } else if (flip.drag) flip.p += (flip.target - flip.p) * .45;
  flip.leaf.pose(flip.p); updateCast();
});
const endP = () => isSingle() ? .62 : 1;   // trang đơn: ra khỏi khung ở ~110°, không cần quay hết 180°
const keyFor = dir => `${idx}:${dir}:${isSingle()}:${Math.round(dims().w)}`;
let trash = [];
function emptyTrash() { trash.forEach(l => l.destroy()); trash = []; }
async function endTurn(committed) {
  const f = flip; if (!f) return;
  if (committed) { if (f.spec.after) (f.spec.after[0] === 'left' ? L : f.spec.after[0] === 'right' ? R : S).replaceChildren(pageEl(...f.spec.after)); }
  else if (f.spec.under) { const k = f.spec.under[0]; (k === 'left' ? L : k === 'right' ? R : S).replaceChildren(pageEl(k, idx)); }
  await nextFrame(); await nextFrame();          // trang tĩnh đã vẽ xong bên dưới rồi mới hạ leaf xuống sau trang
  document.body.classList.remove('turning');
  $('#castR').style.opacity = $('#castL').style.opacity = 0;
  // Tái sử dụng leaf vừa lật: nó chính là leaf "lật ngược" của trang mới -> không phải dựng/gỡ DOM ngay
  if (committed) {
    for (const k in prepared) { prepared[k].leaf.el.style.visibility = 'hidden'; trash.push(prepared[k].leaf); }
    prepared = {};
    resetLive(); idx = f.j;
    const d = -f.dir;
    if (idx + d >= -1 && idx + d <= N()) { prepared[d] = { key: keyFor(d), leaf: f.leaf, spec: leafSpec(d) }; if (f.spec.single && d < 0) f.leaf.el.style.visibility = 'hidden'; }
    else trash.push(f.leaf);
    await nextFrame(); flip = null; landed(true);
  } else {
    prepared[f.dir] = { key: keyFor(f.dir), leaf: f.leaf, spec: f.spec };
    for (const k in prepared) if (!(prepared[k].spec.single && +k < 0)) prepared[k].leaf.el.style.visibility = '';
    flip = null; attachFx(); if (f.wasPlaying) playNarration(audio.narr.currentTime); idle(prepare);
  }
}
async function go(j) {
  if (!story || flip || j === idx || j < -1 || j > N()) return;
  const dir = j > idx ? 1 : -1;
  if (Math.abs(j - idx) > 1) { // nhảy xa (mục lục): đặt trang kề rồi lật một lần
    stopNarration(); dropPrepared(); showStatic(j - dir);
  }
  stopNarration();
  if (reduced.matches) { resetLive(); showStatic(j); landed(false); return; }
  const f = await beginTurn(dir); if (!f) return;
  audio.rustle();
  animateTo(dir > 0 ? endP() : 0, isSingle() ? 620 : 880, ease.inOut, () => endTurn(true));
}
function resetLive() {
  if (liveStory) { liveStory.classList.remove('reading'); liveStory.querySelectorAll('.w.now,.w.done').forEach(w => w.classList.remove('now', 'done')); liveStory.scrollTop = 0; liveStory.querySelectorAll('.seg').forEach(s => s.style.opacity = ''); }
  liveRoot?.classList.remove('playing');
}

/* ---------- Drag-to-turn (chuột & ngón tay) ---------- */
let ptr = null, suppressClick = false;
const book = $('#book');
book.addEventListener('pointerdown', e => {
  if (flip || e.button > 0 || !story || !$('#gate').hidden) return;
  ptr = { id: e.pointerId, x0: e.clientX, y0: e.clientY, started: false, hist: [[performance.now(), e.clientX]] };
});
book.addEventListener('pointermove', async e => {
  if (!ptr || e.pointerId !== ptr.id) return;
  const dx = e.clientX - ptr.x0, dy = e.clientY - ptr.y0;
  ptr.hist.push([performance.now(), e.clientX]); if (ptr.hist.length > 6) ptr.hist.shift();
  if (!ptr.started) {
    if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2 || ptr.pending) return;
    const br = book.getBoundingClientRect(), single = isSingle();
    let dir = dx < 0 ? 1 : -1;
    if (!single) { const onRight = ptr.x0 > br.left + br.width / 2; if ((onRight && dx > 0) || (!onRight && dx < 0)) { ptr = null; return; } }
    if (idx + dir < -1 || idx + dir > N()) { ptr = null; return; }
    ptr.pending = true;
    const wasPlaying = !audio.narr.paused; audio.narr.pause();
    const f = await beginTurn(dir); if (!f || !ptr) { if (f) endTurn(false); return; }
    f.wasPlaying = wasPlaying; f.drag = true; ptr.started = true; ptr.dir = dir;
    const hingeX = single ? br.left : br.left + br.width / 2;
    ptr.hingeX = hingeX; ptr.w = f.leaf.w; ptr.g = Math.max(ptr.w * .3, Math.abs(ptr.x0 - hingeX));
    try { book.setPointerCapture(e.pointerId); } catch {}
    audio.rustle();
  }
  if (!ptr.started || !flip) return;
  let p;
  if (flip.spec.single && ptr.dir < 0) p = endP() * (1 - Math.min(1, Math.max(0, dx / (ptr.w * .9))));
  else p = Math.min(endP(), Math.acos(Math.max(-1, Math.min(1, (e.clientX - ptr.hingeX) / ptr.g))) / Math.PI);
  flip.target = p;
});
function release(e) {
  if (!ptr || (e && e.pointerId !== ptr.id)) return;
  const pr = ptr; ptr = null;
  if (!pr.started || !flip) return;
  suppressClick = true; setTimeout(() => suppressClick = false, 50);
  const h = pr.hist, v = h.length > 1 ? (h[h.length - 1][1] - h[0][1]) / Math.max(1, h[h.length - 1][0] - h[0][0]) : 0; // px/ms
  const p = flip.target; flip.p = flip.p; // giữ vị trí hiện tại
  const E = endP(), mid = E * .45;
  const forward = pr.dir > 0 ? (v < -.35 || (p > mid && v < .35)) : (v > .35 || (p < E - mid && v > -.35));
  const target = forward ? (pr.dir > 0 ? E : 0) : (pr.dir > 0 ? 0 : E);
  animateTo(target, 160 + 520 * Math.abs(target - flip.p) / E, ease.out, () => endTurn(forward));
}
book.addEventListener('pointerup', release); book.addEventListener('pointercancel', release);
book.addEventListener('click', e => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);
// bấm từ / nút trong trang (uỷ quyền sự kiện, vì trang được cache)
book.addEventListener('click', e => {
  if (flip) return;
  const w = e.target.closest('.w'); if (w && liveStory?.contains(w)) { seekWord(+w.dataset.k); return; }
  const b = e.target.closest('[data-act]'); if (b && (L.contains(b) || R.contains(b) || S.contains(b))) { sfx.pop(); act(b.dataset.act); }
});

/* ---------- After landing ---------- */
function attachFx() {
  artFx?.stop(); artFx = null;
  const art = liveRoot?.querySelector('.art'); if (!art) return;
  let cv = art.querySelector('canvas'); if (!cv) { cv = document.createElement('canvas'); art.append(cv); }
  const n = N(), count = idx === n - 1 || idx >= n ? 46 : idx < 0 ? 24 : moodOf(idx) === 'day' ? 3 : 5;
  artFx = fireflies(cv, { count, teal: .12, big: true });
}
function landed(animated) {
  const n = N(); history.replaceState(null, '', `#/${story.id}/${idx + 1}`);
  track.landed(story.id, idx, n);
  $('#prevBtn').disabled = idx <= -1; $('#nextBtn').disabled = idx >= n;
  $$('#dots button').forEach((d, k) => { d.classList.toggle('on', k === idx + 1); d.classList.toggle('seen', k < idx + 1); });
  $$('#tocList button').forEach((d, k) => d.classList.toggle('on', k === idx + 1));
  liveRoot = isSingle() ? S.firstElementChild : L.firstElementChild;
  liveStory = (isSingle() ? S : R).querySelector('.story');
  if (!isSingle()) liveRoot = $('#book');
  const art = (isSingle() ? S : L).querySelector('.art');
  if (art && animated) { art.classList.add('pop'); const fg = art.querySelector('.fg'); const off = () => art.classList.remove('pop'); if (fg) fg.addEventListener('animationend', off, { once: true }); else setTimeout(off, 1200); }
  idle(attachFx);
  sky.count = idx < 0 ? 14 : idx >= n ? 60 : Math.min(42, 8 + idx * 6);
  const m = idx < 0 ? story.cover.music : idx >= n ? story.ending.music : story.pages[idx].music;
  if (audio.ready) audio.playMusic(url(m));
  words = idx >= 0 && idx < n ? story.pages[idx].words : []; lastK = -1;
  setPlayUI('idle'); updateProgress(0);
  $('#playBtn').disabled = false;
  $('#playBtn').classList.toggle('breathe', idx < n && !reading);
  if (idx >= n) {
    refreshShelfProgress(story.id, 3);
    if (animated) setTimeout(() => sfx.chime(), 300);
  } else if (idx >= Math.floor(n / 2)) refreshShelfProgress(story.id, 2);
  if (animated && idx >= 0 && idx < n) sfx.ting();
  markMore();
  $('#live').textContent = idx < 0 ? `Bìa truyện ${story.title}` : idx >= n ? 'Hết truyện. Bé giỏi lắm!' : `${story.pages[idx].chapter}: ${story.pages[idx].title}`;
  preloadAround(Math.max(0, idx));
  setTimeout(() => idle(() => { for (const k of [idx - 1, idx + 1, idx + 2]) if (k >= -1 && k <= n) { if (isSingle()) pageEl('single', k); else { pageEl('left', k); pageEl('right', k); } } idle(prepare); }), 450);
  if (reading && words.length) autoTimer = setTimeout(() => playNarration(0), animated ? 350 : 200);
}
function act(a) {
  if (a === 'begin') { audio.unlock(); reading = true; hideGate(); if (idx === 0) playNarration(0); else go(0); }
  if (a === 'toc') openToc();
  if (a === 'rate') openRating();
  if (a === 'restart') { reading = true; go(0); }
  if (a === 'home') location.hash = '#/';
  if (a === 'next-episode') {
    const next = nextEpisodes.get(story.id);
    if (next) { audio.unlock(); location.hash = `#/${next.id}/0`; }
  }
}
// chữ còn phía dưới -> mờ mép dưới để bé biết còn chữ
function markMore() { const el = liveStory; if (!el) return; el.classList.toggle('more', el.scrollHeight - el.clientHeight - el.scrollTop > 12); }

/* ---------- Narration + highlight ---------- */
function playNarration(from = 0) {
  if (!story || idx < 0 || idx >= N() || flip) return;
  audio.unlock(); reading = true; $('#playBtn').classList.remove('breathe');
  const p = story.pages[idx], n = audio.narr, src = url(p.audio);
  if (!n.src.endsWith(src)) n.src = src;
  const start = () => { n.currentTime = from; n.play().then(() => setPlayUI('playing')).catch(e => console.warn('play', e)); };
  if (n.readyState >= 1) start(); else n.addEventListener('loadedmetadata', start, { once: true });
  liveStory?.classList.add('reading'); liveRoot?.classList.add('playing');
}
function stopNarration() { clearTimeout(autoTimer); audio.narr.pause(); liveRoot?.classList.remove('playing'); }
function togglePlay() {
  if (flip) return;
  if (!words.length) { if (idx < 0) act('begin'); else if (idx >= N()) act('restart'); return; }
  const n = audio.narr;
  if (!n.paused) { n.pause(); reading = false; clearTimeout(autoTimer); setPlayUI('paused'); liveRoot?.classList.remove('playing'); return; }
  const ended = n.ended || (n.currentTime > 0 && n.duration && n.currentTime >= n.duration - .05);
  const sameSrc = n.src.endsWith(url(story.pages[idx].audio));
  playNarration(sameSrc && !ended ? n.currentTime : 0);
}
function seekWord(k) { const w = words[k]; if (w) playNarration(Math.max(0, w.s - .05)); }
audio.narr.addEventListener('ended', () => {
  setPlayUI('ended'); liveRoot?.classList.remove('playing'); mark(words.length);
  if (prefs.auto && reading && idx < N()) autoTimer = setTimeout(() => go(idx + 1), 1500);
});
addTask(() => { // đồng bộ chữ trong cùng vòng rAF
  const n = audio.narr; if (n.paused || !story || idx < 0 || idx >= N() || flip) return;
  const t = n.currentTime; updateProgress(t / (n.duration || story.pages[idx].duration));
  let lo = 0, hi = words.length - 1, k = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (words[m].s <= t + .04) { k = m; lo = m + 1; } else hi = m - 1; }
  if (k !== lastK) mark(k);
});
function mark(k) {
  const el = liveStory; if (!el) return;
  const ws = el.querySelectorAll('.w');
  const prev = lastK; lastK = k;
  if (k > prev && prev >= -1) { for (let i = Math.max(0, prev); i < k && i < ws.length; i++) ws[i].classList.add('done'); ws[prev]?.classList.remove('now'); }
  else ws.forEach((w, i) => { w.classList.toggle('done', i < k); w.classList.remove('now'); });
  const cur = ws[k]; cur?.classList.add('now');
  if (cur) { const r = cur.getBoundingClientRect(), b = el.getBoundingClientRect(); if (r.bottom > b.bottom - 8 || r.top < b.top) el.scrollTo({ top: el.scrollTop + r.top - b.top - b.height * .35, behavior: 'smooth' }); }
  if (k >= words.length - 1) el.classList.remove('more');
  const g = words[k]?.g; el.querySelectorAll('.seg').forEach(s => s.style.opacity = g == null || +s.dataset.g === g || k >= words.length ? 1 : .78);
}
function setPlayUI(s) {
  const b = $('#playBtn'), ic = s === 'playing' ? 'pause' : (s === 'ended' || idx >= N()) ? 'replay' : 'play';
  b.querySelector('i').replaceChildren(iconEl(ic));
  $('#playLabel').textContent = idx >= N() ? 'Nghe lại' : idx < 0 ? 'Bắt đầu' : s === 'playing' ? 'Tạm dừng' : s === 'ended' ? 'Nghe lại' : s === 'paused' ? 'Nghe tiếp' : 'Nghe kể';
  b.setAttribute('aria-label', $('#playLabel').textContent + ' (Space)');
}
let lastProg = -1;
function updateProgress(f) { f = Math.min(1, Math.max(0, f)); if (Math.abs(f - lastProg) < .002) return; lastProg = f; const r = $('#progress'); r.style.setProperty('--p', f.toFixed(4)); r.classList.toggle('live', f > 0); }

/* ---------- Dots / TOC / Gate / Settings ---------- */
function buildDots() {
  const n = N(); $('#dots').classList.toggle('compact', n > 8); $('#dots').replaceChildren(...Array.from({ length: n + 2 }, (_, k) => h('button', { tabindex: '-1', 'aria-label': `Trang ${k}` })));
  $$('#dots button').forEach((d, k) => d.onclick = () => { sfx.tick(); go(k - 1); });
}
function buildToc() {
  $('#tocTitle').textContent = story.title;
  const rows = [{ k: -1, img: story.cover.image.replace('.webp', '-thumb.webp'), c: 'BÌA', t: 'Bìa truyện', d: '' }]
    .concat(story.pages.map((p, k) => ({ k, img: p.image.replace('.webp', '-thumb.webp'), c: p.chapter.toUpperCase(), t: p.title, d: fmt(p.duration) })))
    .concat([{ k: N(), img: story.ending.image.replace('.webp', '-thumb.webp'), c: 'KẾT', t: story.ending.title, d: '' }]);
  $('#tocList').replaceChildren(...rows.map(r => h('li', {}, h('button', { dataset: { k: String(r.k) } },
    h('img', { src: url(r.img), alt: '', loading: 'lazy' }),
    h('span', {}, h('small', {}, r.c), h('b', {}, r.t)),
    h('span', { class: 'd' }, r.d)))));
  $$('#tocList button').forEach(b => b.onclick = () => { sfx.pop(); $('#tocDlg').close(); go(+b.dataset.k); });
}
function openToc() { $('#tocDlg').showModal(); }
const ratingDialog = $('#ratingDlg');
let ratingStoryId = null;
function openRating() {
  if (!story || flip || ratingDialog.open) return;
  const { id, title } = story;
  if (ratingStoryId !== id) {
    const body = $('#ratingBody');
    body.replaceChildren($('#ratingTemplate').content.cloneNode(true));
    paintIcons(body);
    $('#ratingStory').textContent = title;
    mountRating(body.querySelector('[data-rating]'), id, publicRatings.get(id), rating => refreshShelfRating(id, rating));
    ratingStoryId = id;
  }
  clearTimeout(autoTimer);
  if (!audio.narr.paused) togglePlay();
  ratingDialog.showModal();
}
function setGate(open) {
  $('#gate').hidden = !open;
  $('.topbar').inert = $('main').inert = open;
}
function showGate() {
  $('#gateImg').src = url(story.cover.image); $('#gateTitle').textContent = story.title; $('#gateTag').textContent = story.tagline;
  setGate(true); gateGuide.say('gate');
  $('#startBtn').focus({ preventScroll: true });
}
function hideGate() { setGate(false); }
const musicFor = i => i < 0 ? story.cover.music : i >= N() ? story.ending.music : story.pages[i].music;
$('#startBtn').onclick = () => { audio.unlock(); sfx.pop(); reading = true; hideGate(); $('#playBtn').focus(); audio.playMusic(url(musicFor(idx))); if (idx < 0) setTimeout(() => go(0), 700); else if (idx < N()) playNarration(0); };
$('#quietBtn').onclick = () => { reading = false; hideGate(); $('#playBtn').focus(); };
$('#gateHomeBtn').onclick = () => { sfx.pop(); act('home'); };
$$('dialog [data-close]').forEach(b => b.onclick = () => { sfx.tick(); b.closest('dialog').close(); });
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
$('#tocBtn').onclick = () => { sfx.pop(); openToc(); };
$('#ratingBtn').onclick = () => { sfx.pop(); openRating(); };
$('#homeBtn').onclick = () => { sfx.pop(); location.hash = '#/'; };
$('#fsBtn').onclick = () => { sfx.tick(); if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); };
// Cổng bố mẹ: giữ nút khoá 1,5 giây mới mở cài đặt (bé bấm nhanh thì không mở)
{
  const b = $('#setBtn'); let t = 0, held = false;
  const start = e => { if (e.button > 0) return; audio.unlock(); held = false; b.classList.add('holding'); clearTimeout(t); t = setTimeout(() => { held = true; b.classList.remove('holding'); sfx.unlock(); $('#setDlg').showModal(); }, 1500); };
  const stop = () => { clearTimeout(t); b.classList.remove('holding'); if (!held) { sfx.tick(); $('#live').textContent = 'Bố mẹ giữ nút khoá hai giây để mở cài đặt'; } };
  b.addEventListener('pointerdown', start); b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop); b.addEventListener('pointerleave', stop);
  b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) start(e); } });
  b.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') stop(); });
  b.addEventListener('contextmenu', e => e.preventDefault());
}
function reflectPrefs() {
  $('#voiceVol').value = prefs.voiceVol; $('#musicVol').value = prefs.musicVol; $('#sfxChk').checked = prefs.sfx; $('#autoChk').checked = prefs.auto;
  const mb = $('#musicBtn'); mb.setAttribute('aria-pressed', prefs.musicOn); mb.querySelector('i').replaceChildren(iconEl(prefs.musicOn ? 'music' : 'mute')); mb.setAttribute('aria-label', prefs.musicOn ? 'Tắt nhạc nền' : 'Bật nhạc nền');
  if (getComputedStyle(document.documentElement).getPropertyValue('--fs').trim() != String(prefs.fs)) { document.documentElement.style.setProperty('--fs', prefs.fs); dropPrepared(); idle(prepare); }
  audio.applyPrefs(); savePrefs();
}
$('#voiceVol').oninput = e => { prefs.voiceVol = +e.target.value; reflectPrefs(); };
$('#musicVol').oninput = e => { prefs.musicVol = +e.target.value; prefs.musicOn = prefs.musicVol > 0; reflectPrefs(); };
$('#sfxChk').onchange = e => { prefs.sfx = e.target.checked; reflectPrefs(); };
$('#autoChk').onchange = e => { prefs.auto = e.target.checked; reflectPrefs(); };
$('#fontUp').onclick = () => { prefs.fs = Math.min(1.4, +(prefs.fs + .1).toFixed(2)); reflectPrefs(); };
$('#fontDown').onclick = () => { prefs.fs = Math.max(.8, +(prefs.fs - .1).toFixed(2)); reflectPrefs(); };
$('#musicBtn').onclick = () => { audio.unlock(); sfx.tick(); prefs.musicOn = !prefs.musicOn; if (prefs.musicOn && story && !audio.musicUrl) audio.playMusic(url(musicFor(idx))); reflectPrefs(); };
const bump = el => { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); };
$('#prevBtn').onclick = () => { sfx.pop(); go(idx - 1); };
$('#nextBtn').onclick = () => { sfx.pop(); go(idx + 1); };
$('#playBtn').onclick = () => { sfx.pop(); bump($('#playBtn')); togglePlay(); };

/* ---------- Keyboard, parallax, resize ---------- */
addEventListener('keydown', e => {
  if (!story || $('#reader').hidden || document.querySelector('dialog[open]') || e.target.matches('input')) return;
  if (!$('#gate').hidden) return;
  if (e.repeat && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(idx + 1); }
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(idx - 1); }
  else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); togglePlay(); }
  else if (e.key.toLowerCase() === 'm') $('#musicBtn').click();
  else if (e.key.toLowerCase() === 'f') $('#fsBtn').click();
  else if (e.key === 'Home') go(-1); else if (e.key === 'End') go(N());
});
let tx = 0, ty = 0, cx = 0, cy = 0, pw = '';
const touchOnly = matchMedia('(hover:none)');
addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { tx = (e.clientX / innerWidth - .5) * 2; ty = (e.clientY / innerHeight - .5) * 2; } }, { passive: true });
addTask(t => { // parallax: chỉ ghi transform lên 2 lớp của trang đang mở, tạm dừng khi lật
  if (flip || reduced.matches || !story) return;
  if (touchOnly.matches) { tx = Math.sin(t / 3200) * .5; ty = Math.cos(t / 4100) * .4; }
  cx += (tx - cx) * .06; cy += (ty - cy) * .06;
  const key = `${cx.toFixed(3)},${cy.toFixed(3)}`; if (key === pw) return; pw = key;
  const art = (isSingle() ? S : L).querySelector('.art'); if (!art) return;
  const bg = art.querySelector('.bgw'), fg = art.querySelector('.fgw');
  if (bg) bg.style.transform = `translate3d(${(cx * -8).toFixed(2)}px,${(cy * -6).toFixed(2)}px,0)`;
  for (const l of art.querySelectorAll('.lay')) { const d = +l.dataset.d || .5; l.style.transform = `translate3d(${(cx * -(8 + 22 * d)).toFixed(2)}px,${(cy * -(6 + 10 * d)).toFixed(2)}px,0)`; }
  if (fg) fg.style.transform = `translate3d(${(cx * -26).toFixed(2)}px,${(cy * -6).toFixed(2)}px,0)`;
});
let rz = 0;
function relayout() { if (!story || $('#reader').hidden || flip) return; dropPrepared(); cache.clear(); const playing = !audio.narr.paused, t = audio.narr.currentTime; showStatic(idx); landed(false); if (playing) playNarration(t); }
mobileQ.addEventListener('change', relayout);
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (!flip) { dropPrepared(); idle(prepare); } }, 200); });
document.addEventListener('visibilitychange', () => { if (document.hidden && !audio.narr.paused) { audio.narr.pause(); setPlayUI('paused'); } });

/* ---------- Router ---------- */
let openingId = null;
function setReaderView(active) {
  document.body.classList.toggle('is-reading', active);
  $('#reader').hidden = $('#tocBtn').hidden = $('#ratingBtn').hidden = !active;
  $('#library').hidden = $('#topicBtn').hidden = active;
}
function route() {
  const m = location.hash.match(/^#\/([\w-]+)(?:\/(\d+))?/);
  const id = m?.[1] ?? null;
  openingId = id;
  if (id !== story?.id) {
    if (ratingDialog.open) ratingDialog.close();
    stopNarration(); audio.stopMusic(); dropPrepared(); reading = false; hideGate();
  }
  if (m) openStory(id, +(m[2] || 0)).catch(err => { if (openingId !== id) return; console.error(err); $('#loader').hidden = true; location.hash = '#/'; });
  else {
    $('#loader').hidden = true; setReaderView(false); sky.count = 14;
    document.title = 'Tủ Truyện Giấy · Truyện tranh pop-up có giọng kể';
    libGuide.say(story ? 'back' : 'hello');
    if (story) $('#homeBtn').focus({ preventScroll: true });
    story = null; artFx?.stop(); artFx = null;
  }
}
paintIcons(); reflectPrefs();
await loadLibrary();
addEventListener('hashchange', () => { const m = location.hash.match(/^#\/([\w-]+)\/(\d+)/); if (m && story?.id === m[1]) { const j = +m[2] - 1; if (j !== idx) go(j); } else route(); });
route();
// API nhỏ cho kiểm thử tự động
window.storybook = { get state() { return { story: story?.id, idx, turning: !!flip, reading, playing: !audio.narr.paused, t: audio.narr.currentTime, music: audio.musicUrl, lastK }; }, go, togglePlay, start: () => $('#startBtn').click(),
  // giữ trang lật ở vị trí p (0..1) — dùng cho kiểm thử/ảnh chụp
  async holdTurn(dir, p) { if (!flip) { await beginTurn(dir); } if (flip) { flip.anim = null; flip.drag = false; flip.p = flip.target = p; flip.leaf.pose(p); updateCast(); } },
  releaseTurn(commit) { if (flip) animateTo(commit ? (flip.dir > 0 ? endP() : 0) : (flip.dir > 0 ? 0 : endP()), 400, ease.out, () => endTurn(commit)); } };
