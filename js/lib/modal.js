// Toast notifications + confirm dialogs.
function getContainer() {
  let c = document.getElementById('toast-container');
  if (!c) {
    c = document.createElement('div');
    c.id = 'toast-container';
    c.className = 'toast-container';
    document.body.appendChild(c);
  }
  return c;
}
function toast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = message;
  getContainer().appendChild(el);
  setTimeout(() => el.remove(), 4000);
  if (window.playSound && type !== 'info') playSound(type);
}

// v5.2: tiny WebAudio UI blips — honors Sound settings (v5.sound / v5.soundVol)
window.playSound = function (kind) {
  try {
    if (localStorage.getItem('v5.sound') === '0') return;
    // per-event toggles (Settings → Sound): success = rewards, others = notifications
    if (kind === 'success' && localStorage.getItem('v5.sndReward') === '0') return;
    if (kind !== 'success' && kind !== 'error' && localStorage.getItem('v5.sndNotif') === '0') return;
    const vol = Math.max(0, Math.min(1, Number(localStorage.getItem('v5.soundVol') || 40) / 100));
    if (!vol) return;
    const ctx = window.__audioCtx || (window.__audioCtx = new (window.AudioContext || window.webkitAudioContext)());
    const o = ctx.createOscillator(), g = ctx.createGain();
    const freq = kind === 'error' ? 220 : (kind === 'success' ? 660 : 440);
    o.type = kind === 'error' ? 'sawtooth' : 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol * 0.08, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.25);
  } catch (e) {}
};
const toastSuccess = (m) => toast(m, 'success');
const toastError = (m) => toast(m, 'error');

// Confirmation dialog (returns Promise<boolean>).
function confirmDialog(message) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal">
        <p style="margin-bottom:1rem">${message}</p>
        <div class="row" style="justify-content:flex-end">
          <button class="btn ghost" data-no>Cancel</button>
          <button class="btn danger" data-yes>Confirm</button>
        </div>
      </div>`;
    document.body.appendChild(backdrop);
    backdrop.querySelector('[data-yes]').addEventListener('click', () => { backdrop.remove(); resolve(true); });
    backdrop.querySelector('[data-no]').addEventListener('click', () => { backdrop.remove(); resolve(false); });
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) { backdrop.remove(); resolve(false); } });
  });
}

// Generic modal.
function openModal(html, { wide = false } = {}) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const modal = document.createElement('div');
  modal.className = 'modal' + (wide ? ' wide' : '');
  modal.innerHTML = html;
  backdrop.appendChild(modal);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });
  document.body.appendChild(backdrop);
  modal.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeModal));
  return modal;
}
function closeModal() {
  document.querySelectorAll('.modal-backdrop').forEach(b => b.remove());
}
