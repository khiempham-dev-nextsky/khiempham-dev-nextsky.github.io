const number = new Intl.NumberFormat('vi-VN');
const shortNumber = new Intl.NumberFormat('vi-VN', { notation: 'compact' });
const decimal = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export function ratingLabel(rating, compact = false) {
  if (!rating?.count) return compact ? 'Chưa chấm' : 'Chưa có đánh giá';
  const score = `${decimal.format(rating.total / rating.count)}/5`;
  return compact ? `${score} (${shortNumber.format(rating.count)})` : `${score} · ${number.format(rating.count)} đánh giá`;
}
export const viewLabel = (views, compact = false) => compact ? shortNumber.format(views ?? 0) : `${number.format(views ?? 0)} lượt xem`;

const mounted = new WeakSet();
export function mountRating(panel, slug, summary, onSave) {
  if (!panel || mounted.has(panel)) return;
  mounted.add(panel);
  const endpoint = `/api/ratings/${encodeURIComponent(slug)}`;
  const aggregate = panel.querySelector('[data-rating-summary]');
  const status = panel.querySelector('[role=status]');
  const buttons = [...panel.querySelectorAll('[data-score]')];
  let saving = false;
  const render = rating => {
    aggregate.textContent = ratingLabel(rating);
    for (const button of buttons) {
      const value = Number(button.dataset.score);
      button.setAttribute('aria-pressed', String(value === rating?.mine));
      button.classList.toggle('is-filled', value <= (rating?.mine ?? 0));
    }
  };
  render(summary);
  const ready = fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(6000) })
    .then(res => res.ok ? res.json() : null)
    .then(rating => { if (rating && !saving) render(rating); })
    .catch(() => {});
  for (const button of buttons) button.onclick = async () => {
    if (saving) return;
    saving = true;
    panel.setAttribute('aria-busy', 'true');
    status.textContent = 'Đang lưu đánh giá…';
    try {
      await ready;
      const res = await fetch(endpoint, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score: Number(button.dataset.score) }), signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        status.textContent = res.status === 429 ? 'Bé chờ một chút rồi thử lại nhé.' : 'Chưa lưu được. Bé thử lại nhé.';
        return;
      }
      const rating = await res.json();
      render(rating);
      onSave(rating);
      status.textContent = `Đã lưu ${rating.mine} sao. Cảm ơn bé!`;
    } catch {
      status.textContent = 'Chưa lưu được. Bé thử lại nhé.';
    } finally {
      saving = false;
      panel.removeAttribute('aria-busy');
    }
  };
}
