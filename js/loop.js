// Một vòng requestAnimationFrame duy nhất cho toàn bộ hiệu ứng (lật trang, parallax, đom đóm, đồng bộ chữ)
const tasks = new Set(); let running = false;
function tick(t) { for (const f of tasks) { try { f(t); } catch (e) { console.error(e); } } if (tasks.size) requestAnimationFrame(tick); else running = false; }
export function addTask(fn) { tasks.add(fn); if (!running) { running = true; requestAnimationFrame(tick); } return () => tasks.delete(fn); }
export const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
