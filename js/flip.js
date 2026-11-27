// ===== Lật trang 3D có độ cong: trang được chia thành K dải dọc, mỗi dải xoay quanh mép dải trước =====
// Chỉ thay đổi transform/opacity mỗi khung hình. Bản lề ở cạnh trái của "leaf" (gáy sách hoặc mép trái trang đơn).
export function createLeaf(host, { front, back, w, h, left, K = 12 }) {
  const leaf = document.createElement('div');
  leaf.className = 'leaf3d'; leaf.style.cssText = `left:${left}px;width:${w}px;height:${h}px`;
  const sw = w / K, strips = [];
  for (let i = 0; i < K; i++) {
    const s = document.createElement('div'); s.className = 'strip';
    const stripW = sw + (i < K - 1 ? 1 : 0); // chồng 1px để không hở đường nối
    s.style.width = stripW + 'px';
    const face = (src, cls, off) => {
      const f = document.createElement('div'); f.className = 'sf ' + cls;
      const inner = document.createElement('div'); inner.className = 'sfi';
      inner.style.cssText = `width:${w}px;height:${h}px;transform:translate3d(${-off}px,0,0)`;
      const c = src.cloneNode(true); c.querySelectorAll('.pop').forEach(x => x.classList.remove('pop')); inner.append(c);
      const lit = document.createElement('i'); lit.className = 'lit';
      const sh = document.createElement('i'); sh.className = 'sheen';
      f.append(inner, lit, sh); s.append(f); return { lit, sh };
    };
    const F = face(front, 'front', i * sw), B = face(back, 'back', w - i * sw - stripW);
    leaf.append(s); strips.push({ el: s, F, B, last: '' });
  }
  host.append(leaf);
  return {
    el: leaf, tip: w, w,
    pose(p, bendMax = 46) {
      const A = p * 180, bend = Math.sin(p * Math.PI) * bendMax;
      let x = 0, z = 0;
      for (let i = 0; i < K; i++) {
        const st = strips[i], s = K > 1 ? i / (K - 1) : 0;
        let a = A + bend * s * s * (3 - 2 * s); a = a < 0 ? 0 : a > 180 ? 180 : a;
        const tf = `translate3d(${x.toFixed(2)}px,0,${z.toFixed(2)}px) rotateY(${(-a).toFixed(2)}deg)`;
        if (tf !== st.last) { st.el.style.transform = tf; st.last = tf; }
        const r = a * Math.PI / 180; x += sw * Math.cos(r); z += sw * Math.sin(r);
        const fr = a < 90 ? a / 90 : 1, bk = a > 90 ? (180 - a) / 90 : 1;
        st.F.lit.style.opacity = (.3 * fr * fr).toFixed(3);
        st.F.sh.style.opacity = (.16 * Math.sin(Math.min(a, 90) / 90 * Math.PI)).toFixed(3);
        st.B.lit.style.opacity = (.3 * bk * bk).toFixed(3);
        st.B.sh.style.opacity = (.16 * Math.sin(Math.min(180 - a, 90) / 90 * Math.PI)).toFixed(3);
      }
      this.tip = x;
    },
    destroy() { leaf.remove(); }
  };
}
export const ease = {
  inOut: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  out: t => 1 - Math.pow(1 - t, 3)
};
