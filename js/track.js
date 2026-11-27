// Thống kê nghe ẩn danh: mở truyện, tới trang nào, nghe hết. Không cookie, không định danh.
// Mỗi lần mở truyện, một trang chỉ đếm một lần. Gom 2 giây rồi gửi một lô bằng sendBeacon (không chặn UI).
// Tắt: localStorage['tu-truyen-giay.noTrack'] = '1'
const OFF = (() => { try { return localStorage.getItem('tu-truyen-giay.noTrack') === '1'; } catch { return false; } })();
let queue = [], timer = 0, seen = new Set();

function flush() {
  clearTimeout(timer); timer = 0;
  if (!queue.length) return;
  const body = JSON.stringify({ events: queue.splice(0, 20) });
  if (!(navigator.sendBeacon && navigator.sendBeacon('/api/events', body))) fetch('/api/events', { method: 'POST', body, keepalive: true }).catch(() => {});
  if (queue.length) flush();
}
function push(story, kind, page = 0) {
  if (OFF) return;
  queue.push({ story, kind, page });
  if (queue.length >= 20) flush(); else if (!timer) timer = setTimeout(flush, 2000);
}
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

export const track = {
  open(story) { seen = new Set(); push(story, 'open'); },
  // idx: -1 bìa, 0..n-1 các trang, n trang Hết
  landed(story, idx, n) {
    const key = idx >= n ? 'end' : idx;
    if (idx < 0 || seen.has(key)) return;
    seen.add(key);
    if (idx >= n) push(story, 'complete'); else push(story, 'page', idx + 1);
  },
};
