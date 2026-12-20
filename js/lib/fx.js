// ============================================================
// Coin Swap — FX layer: confetti celebrations + juice helpers.
// Loaded early; everything is dependency-free DOM/CSS.
// ============================================================

window.Fx = {
  _colors: ['#f2b63c', '#ffd257', '#34e0a1', '#5ca9ff', '#ff6470', '#ffffff'],

  // Confetti burst. opts: { count, spread, originY (0-1 of viewport) }
  confetti(opts = {}) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const count = opts.count || 90;
    const originY = opts.originY ?? 0.35;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const p = document.createElement('div');
      p.className = 'fx-confetti';
      const size = 6 + Math.random() * 7;
      const x = 50 + (Math.random() - 0.5) * (opts.spread || 30); // vw
      const drift = (Math.random() - 0.5) * 26;                    // vw
      const fall = 55 + Math.random() * 45;                        // vh
      const rot = (Math.random() - 0.5) * 900;
      p.style.cssText =
        'left:' + x + 'vw;top:' + (originY * 100) + 'vh;' +
        'width:' + size + 'px;height:' + (size * (Math.random() > 0.5 ? 1 : 0.45)) + 'px;' +
        'background:' + this._colors[(Math.random() * this._colors.length) | 0] + ';' +
        '--fx-drift:' + drift + 'vw;--fx-fall:' + fall + 'vh;--fx-rot:' + rot + 'deg;' +
        'animation-duration:' + (1.5 + Math.random() * 1.4) + 's;' +
        'animation-delay:' + (Math.random() * 0.25) + 's;' +
        'border-radius:' + (Math.random() > 0.7 ? '50%' : '2px');
      frag.appendChild(p);
    }
    document.body.appendChild(frag);
    setTimeout(() => {
      document.querySelectorAll('.fx-confetti').forEach(p => p.remove());
    }, 3400);
  },

  // Big celebration: double burst from both sides.
  celebrate() {
    this.confetti({ count: 110, originY: 0.3, spread: 26 });
    setTimeout(() => this.confetti({ count: 70, originY: 0.42, spread: 18 }), 260);
  },

  // Floating +N / -N that rises and fades near the coin chip.
  coinDelta(delta, anchor) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = document.createElement('div');
    el.className = 'fx-delta ' + (delta > 0 ? 'gain' : 'loss');
    el.textContent = (delta > 0 ? '+' : '−') + Math.abs(delta).toLocaleString();
    if (anchor && anchor.getBoundingClientRect) {
      const r = anchor.getBoundingClientRect();
      el.style.left = (r.left + r.width / 2) + 'px';
      el.style.top = (r.bottom + 6) + 'px';
    } else {
      el.style.left = '50%'; el.style.top = '54px';
    }
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1600);
  },

  // Screen flash for level-ups.
  flash(color = 'rgba(255,210,87,.18)') {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const f = document.createElement('div');
    f.className = 'fx-flash';
    f.style.background = 'radial-gradient(80% 60% at 50% 35%, ' + color + ', transparent 70%)';
    document.body.appendChild(f);
    setTimeout(() => f.remove(), 900);
  },
};
