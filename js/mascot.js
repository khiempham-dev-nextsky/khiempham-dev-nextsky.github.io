// ===== Đom đóm dẫn đường: nói câu ngắn trong bóng thoại, bay nhẹ, chỉ vào nút =====
// Hình vẽ bằng CSS (.firefly trong style.css); module này chỉ đổi lời và trạng thái.
const LINES = {
  hello: ['Chào bé! Tối nay mình nghe truyện gì nào?', 'Bé chọn một cuốn sách trên kệ nhé!', 'Chạm vào cuốn sách bé thích nào!'],
  back: ['Nghe truyện khác nhé?', 'Bé muốn nghe lại cuốn nào?'],
  gate: ['Bấm nút vàng để nghe kể nhé!', 'Sẵn sàng chưa? Bấm nút to để bắt đầu!'],
};
const pick = a => a[Math.floor(Math.random() * a.length)];
export function guide(root) {
  const bubble = root.querySelector('.bubble'), fly = root.querySelector('.firefly');
  let timer = 0;
  function say(key, { hold = 0 } = {}) {
    const text = LINES[key] ? pick(LINES[key]) : key;
    clearTimeout(timer);
    bubble.classList.remove('talk'); void bubble.offsetWidth; // chạy lại hoạt ảnh
    bubble.textContent = text; bubble.classList.add('talk');
    fly.classList.add('excited'); timer = setTimeout(() => fly.classList.remove('excited'), 900 + hold);
  }
  return { say, el: root };
}
