// ===== Âm thanh: giọng kể + nhạc nền (crossfade, ducking) + tiếng lật giấy =====
export class AudioEngine {
  constructor(prefs) {
    this.prefs = prefs; this.ctx = null; this.ready = false;
    this.narr = new Audio(); this.narr.preload = 'auto';
    this.players = [new Audio(), new Audio()].map(el => { el.loop = true; el.preload = 'auto'; return { el, gain: null, src: null, url: '' }; });
    this.cur = 0; this.musicUrl = '';
  }
  // Phải gọi trong một thao tác của người dùng (click/tap) để qua luật autoplay
  unlock() {
    if (this.ready) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    try {
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain(); this.master.connect(c.destination);
      this.voiceBus = c.createGain(); this.voiceBus.connect(this.master);
      this.musicBus = c.createGain(); this.duck = c.createGain();
      this.musicBus.connect(this.duck); this.duck.connect(this.master);
      this.sfxBus = c.createGain(); this.sfxBus.gain.value = .5; this.sfxBus.connect(this.master);
      c.createMediaElementSource(this.narr).connect(this.voiceBus);
      for (const p of this.players) { p.gain = c.createGain(); p.gain.gain.value = 0; c.createMediaElementSource(p.el).connect(p.gain); p.gain.connect(this.musicBus); }
      this.ready = true; this.applyPrefs();
      this.narr.addEventListener('play', () => this.setDuck(true));
      ['pause', 'ended'].forEach(e => this.narr.addEventListener(e, () => this.setDuck(false)));
    } catch (e) { console.warn('WebAudio không khả dụng, dùng volume thường', e); this.ready = false; this.fallback = true; }
    // phát im lặng ngắn để iOS mở khoá
    if (this.ctx) { const b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.ctx.destination); s.start(0); }
  }
  get t() { return this.ctx ? this.ctx.currentTime : 0; }
  applyPrefs() {
    const p = this.prefs;
    if (this.ready) {
      this.voiceBus.gain.setTargetAtTime(p.voiceVol, this.t, .05);
      this.musicBus.gain.setTargetAtTime(p.musicOn ? p.musicVol : 0, this.t, .15);
    } else if (this.fallback) {
      this.narr.volume = p.voiceVol;
      for (const x of this.players) x.el.volume = p.musicOn ? p.musicVol * .5 : 0;
    }
  }
  setDuck(on) { if (this.ready) this.duck.gain.setTargetAtTime(on ? .28 : 1, this.t, on ? .12 : .6); }
  playMusic(url, fade = 2.4) {
    if (!url || url === this.musicUrl) return;
    this.musicUrl = url;
    const old = this.players[this.cur]; this.cur ^= 1; const nu = this.players[this.cur];
    nu.el.src = url; nu.url = url; nu.el.currentTime = 0;
    nu.el.play().catch(() => {});
    if (this.ready) {
      const t = this.t;
      nu.gain.gain.cancelScheduledValues(t); nu.gain.gain.setValueAtTime(0.0001, t); nu.gain.gain.linearRampToValueAtTime(1, t + fade);
      old.gain.gain.cancelScheduledValues(t); old.gain.gain.setValueAtTime(old.gain.gain.value, t); old.gain.gain.linearRampToValueAtTime(0.0001, t + fade);
    }
    setTimeout(() => { if (old.url !== this.musicUrl) old.el.pause(); }, fade * 1000 + 100);
  }
  stopMusic() { this.musicUrl = ''; for (const p of this.players) p.el.pause(); }
  rustle() {
    if (!this.ready || !this.prefs.sfx) return;
    const c = this.ctx, t = c.currentTime, len = .55, b = c.createBuffer(1, c.sampleRate * len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) { const x = i / d.length; d[i] = (Math.random() * 2 - 1) * Math.pow(Math.sin(Math.PI * x), 1.6) * (.6 + .4 * Math.sin(x * 40)); }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(2600, t + len); f.Q.value = .7;
    g.gain.value = .22; s.buffer = b; s.connect(f); f.connect(g); g.connect(this.sfxBus); s.start(t);
  }
}
