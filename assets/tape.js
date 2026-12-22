/* The tape, on the web. Same numbers as TapeView.swift: 60 ms hold, slivers fall at 1500 pt/s², the tape closes in 380 ms. */
(() => {
  const PAPER = '#F2E8D7', INK = '#15110E', MARK = '#2E7BE6', QUIET = '#A89C8A';
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let ctx;
  const audio = () => ctx ||= new (window.AudioContext || window.webkitAudioContext)();

  class Tape {
    constructor(root, take) {
      this.root = root; this.take = take; this.canvas = root.querySelector('canvas');
      this.on = take.snips.map(() => true); this.version = 'before'; this.t = 0; this.close = 0; this.fall = null; this.buffers = {};
      root.querySelectorAll('[data-version]').forEach(b => b.onclick = () => this.pick(b.dataset.version));
      root.querySelector('[data-play]').onclick = () => this.toggle();
      this.plan(); this.words(); new ResizeObserver(() => this.draw()).observe(this.canvas); this.label();
    }
    plan() {
      this.pieces = []; let at = 0;
      this.take.snips.forEach((s, i) => { if (!this.on[i]) return; if (s.start > at) this.pieces.push([at, s.start]); at = s.end; });
      if (at < this.take.seconds) this.pieces.push([at, this.take.seconds]);
      this.clean = this.pieces.reduce((n, p) => n + p[1] - p[0], 0); this.removed = this.take.seconds - this.clean;
    }
    source(t) { for (const [a, b] of this.pieces) { if (t <= b - a) return a + t; t -= b - a; } return this.take.seconds; }
    cleaned(t) { let n = 0; for (const [a, b] of this.pieces) { if (t < a) return n; if (t <= b) return n + t - a; n += b - a; } return n; }
    async load() {
      if (this.buffers.before) return;
      const raw = await (await fetch(this.take.audio)).arrayBuffer();
      this.buffers.before = await audio().decodeAudioData(raw); this.render();
    }
    /* The same edit the app makes: pieces joined with a 12 ms raised-cosine fade that borrows from the removed sound. */
    render() {
      const src = this.buffers.before, x = src.getChannelData(0), r = src.sampleRate;
      const out = audio().createBuffer(1, Math.max(1, Math.round(this.clean * r)), r), y = out.getChannelData(0), h = Math.round(.006 * r);
      let at = 0, total = 0; const joins = [];
      this.pieces.forEach(([a, b], i) => {
        const s = Math.round(a * r); total += b - a; const n = Math.round(total * r) - at;
        if (i) joins.push([at, Math.round(this.pieces[i - 1][1] * r), s]);
        for (let k = 0; k < n && at + k < y.length; k++) y[at + k] = x[s + k] || 0; at += n;
      });
      for (const [j, tail, head] of joins) for (let k = -h; k < h; k++) {
        const g = .5 - .5 * Math.cos(Math.PI * (k + h + .5) / (2 * h));
        if (j + k >= 0 && j + k < y.length) y[j + k] = (x[tail + k] || 0) * (1 - g) + (x[head + k] || 0) * g;
      }
      this.buffers.after = out;
    }
    async play() {
      await audio().resume(); await this.load(); this.halt();
      const buf = this.buffers[this.version]; if (this.t >= buf.duration - .05) this.t = 0;
      const node = audio().createBufferSource(); node.buffer = buf; node.connect(audio().destination); node.start(0, this.t);
      this.node = node; this.began = audio().currentTime - this.t; this.playing = true; this.label();
      node.onended = () => { if (this.node === node) { this.playing = false; this.t = 0; this.label(); this.draw(); } };
      this.tick();
    }
    halt() { if (this.node) { this.node.onended = null; try { this.node.stop(); } catch {} this.node = null; } this.playing = false; }
    pause() { this.halt(); this.label(); }
    toggle() { this.playing ? this.pause() : this.play(); }
    tick() {
      if (!this.playing) return;
      this.t = audio().currentTime - this.began; this.draw(); requestAnimationFrame(() => this.tick());
    }
    async pick(v) {
      if (v === this.version) return this.toggle();
      const place = this.version === 'before' ? this.t : this.source(this.t), was = this.playing;
      this.halt(); this.version = v; this.t = v === 'before' ? place : this.cleaned(place); this.label();
      if (v === 'after' && this.fall === null) { this.t = 0; await this.cut(); return this.play(); }
      this.close = v === 'after' ? 1 : 0; if (v === 'before') this.fall = null; this.draw();
      if (was || v === 'after') this.play();
    }
    async cut() {
      await audio().resume(); this.load();
      if (still.matches) { this.close = 1; this.fall = 9; this.draw(); return; }
      this.snip(); await new Promise(r => setTimeout(r, 60));
      const start = performance.now();
      await new Promise(done => { const step = now => {
        const s = (now - start) / 1000; this.fall = s; const c = Math.min(Math.max((s - .16) / .38, 0), 1); this.close = c * c * (3 - 2 * c);
        this.draw(); s < 1.1 ? requestAnimationFrame(step) : done();
      }; requestAnimationFrame(step); });
      this.fall = 9; this.draw();
    }
    snip() {
      const a = audio(), n = Math.round(a.sampleRate * .11), b = a.createBuffer(1, n, a.sampleRate), y = b.getChannelData(0); let low = 0;
      for (let i = 0; i < n; i++) { const t = i / a.sampleRate, z = Math.random() * 2 - 1; low += (z - low) * .35; y[i] = (z - low) * (Math.exp(-t * 160) * .25 + (t > .045 ? Math.exp(-(t - .045) * 90) * .4 : 0)); }
      const s = a.createBufferSource(); s.buffer = b; s.connect(a.destination); s.start();
    }
    flip(i) {
      this.on[i] = !this.on[i]; const place = this.version === 'before' ? this.t : this.source(this.t), was = this.playing; this.halt();
      this.plan(); if (this.buffers.before) this.render(); this.t = this.version === 'before' ? place : this.cleaned(place); this.words(); this.label(); this.draw(); if (was) this.play();
    }
    words() {
      const box = this.root.querySelector('[data-words]'); if (!box) return; box.replaceChildren();
      for (const w of this.take.words) {
        if (w.snip === undefined) { box.append(w.text + ' '); continue; }
        const s = this.take.snips[w.snip], b = document.createElement('button'); b.className = (s.kind === 'pause' ? 'pause ' : '') + (this.on[w.snip] ? 'cut' : 'kept'); b.type = 'button';
        b.textContent = s.kind === 'pause' ? (s.end - s.start).toFixed(1) + ' s' : s.heard; b.setAttribute('aria-pressed', this.on[w.snip]);
        b.setAttribute('aria-label', (s.kind === 'pause' ? 'Pause of ' + (s.end - s.start).toFixed(1) + ' seconds' : s.heard) + (this.on[w.snip] ? ', cut. Put it back' : ', kept. Cut it')); b.onclick = () => this.flip(w.snip); box.append(b, ' ');
      }
    }
    label() {
      this.root.querySelectorAll('[data-version]').forEach(b => b.setAttribute('aria-pressed', b.dataset.version === this.version));
      const p = this.root.querySelector('[data-play]'); p.setAttribute('aria-label', this.playing ? 'Pause' : 'Play'); p.classList.toggle('playing', !!this.playing);
      const fill = (k, v) => this.root.querySelectorAll(`[data-n="${k}"]`).forEach(e => e.textContent = v);
      const hums = this.take.snips.filter((s, i) => this.on[i] && (s.kind === 'hum' || s.kind === 'habit')).length;
      fill('floor', this.removed.toFixed(1)); fill('ums', (hums / this.take.seconds * 60).toFixed(1)); fill('pace', Math.round(this.take.pace));
    }
    draw() {
      const c = this.canvas, dpr = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight; if (!W) return;
      if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const L = this.take.seconds, h = Math.min(H * .56, 150), bars = this.take.outline, on = this.take.snips.filter((_, i) => this.on[i]);
      const x = t => { const gone = on.reduce((n, s) => n + Math.max(0, Math.min(t, s.end) - s.start), 0); return this.removed / L * W * this.close / 2 + t / L * W - gone / L * W * this.close; };
      const stripe = (a, b, left) => { g.fillStyle = INK; const n = bars.length; for (let i = Math.ceil(a / L * n); i <= Math.min(b / L * n, n - 1); i++) { const k = Math.max(2, bars[i] / 255 * h * .78); g.fillRect(left + (i / n - a / L) * W, (h - k) / 2, Math.max(W / n * .5, 1), k); } };
      for (const [a, b] of this.pieces) { g.fillStyle = PAPER; g.fillRect(x(a), 0, Math.max(x(b) - x(a), .5), h); stripe(a, b, x(a)); }
      on.forEach((s, i) => {
        const w = Math.max((s.end - s.start) / L * W, 1.5); let y = h / 2, turn = 0;
        if (this.fall !== null) { const t = Math.max(0, this.fall - i % 12 * .03), spin = (i % 2 ? 1 : -1) * (64 + i * 53 % 17 * 1.4) * Math.PI / 180, floor = H - 4 - i * 7 % 9 - h / 2 * Math.cos(spin) - w / 2 * Math.abs(Math.sin(spin)); y = Math.min(h / 2 + 1500 * t * t, floor); turn = spin * Math.min(Math.max(y - h / 2, 0) / (floor - h / 2), 1); }
        g.save(); g.translate(x(s.start) + w / 2, y); g.rotate(turn); g.fillStyle = s.kind === 'pause' ? QUIET : MARK; g.fillRect(-w / 2, -h / 2, w, h); g.restore();
        if (this.fall === null) stripe(s.start, s.end, x(s.start));
      });
      if (this.playing || this.t > 0) { g.fillStyle = MARK; g.fillRect(x(this.version === 'before' ? this.t : this.source(this.t)) - 1, 0, 2, h); }
    }
  }
  window.Tape = Tape;
})();
