// ===== Tiếng phản hồi cho bé: tổng hợp bằng WebAudio, không cần file =====
// Dùng chung AudioContext + sfxBus của AudioEngine (site/js/audio.js không sửa).
export function makeSfx(audio) {
  const ok = () => audio.ready && audio.prefs.sfx && audio.ctx;
  function tone(c, bus, { f0, f1 = f0, type = 'sine', t0, dur, gain = .25, attack = .004 }) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t0); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(.0001, t0); g.gain.linearRampToValueAtTime(gain, t0 + attack); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + dur + .02);
  }
  let last = 0;
  return {
    // bấm nút: "pop" tròn, ngắn
    pop() { if (!ok()) return; const c = audio.ctx, t = c.currentTime; if (t - last < .05) return; last = t; tone(c, audio.sfxBus, { f0: 620, f1: 300, t0: t, dur: .11, gain: .3 }); },
    // nút phụ / chấm trang: tick khẽ
    tick() { if (!ok()) return; const c = audio.ctx, t = c.currentTime; tone(c, audio.sfxBus, { f0: 1400, f1: 900, type: 'triangle', t0: t, dur: .06, gain: .12 }); },
    // trang mở xong: "ting" chuông nhỏ
    ting() { if (!ok()) return; const c = audio.ctx, t = c.currentTime; tone(c, audio.sfxBus, { f0: 1046, t0: t, dur: .5, gain: .14 }); tone(c, audio.sfxBus, { f0: 1568, t0: t + .01, dur: .35, gain: .07 }); },
    // hết truyện: chuỗi ba nốt đi lên
    chime() { if (!ok()) return; const c = audio.ctx, t = c.currentTime; [523, 659, 784, 1046].forEach((f, i) => { tone(c, audio.sfxBus, { f0: f, t0: t + i * .14, dur: .6, gain: .16 }); tone(c, audio.sfxBus, { f0: f * 2, t0: t + i * .14, dur: .3, gain: .05, type: 'triangle' }); }); },
    // cổng bố mẹ mở: hai nốt
    unlock() { if (!ok()) return; const c = audio.ctx, t = c.currentTime; tone(c, audio.sfxBus, { f0: 440, t0: t, dur: .12, gain: .14, type: 'triangle' }); tone(c, audio.sfxBus, { f0: 660, t0: t + .1, dur: .2, gain: .14, type: 'triangle' }); }
  };
}
