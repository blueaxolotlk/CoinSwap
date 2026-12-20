// Global chat: live-ish message list (polls the local store), send, report.

// Very light profanity filter for the young audience.
const BLOCKED = ['badword1', 'badword2']; // extend in config
function clean(text) {
  let out = text;
  for (const w of BLOCKED) out = out.replace(new RegExp(w, 'gi'), '****');
  return out;
}

CSPages['chat'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const me = D.getProfileByUser(session.id);

  el.innerHTML = `
    <div class="page-header"><div class="page-title">Global Chat</div><span class="badge active">public</span></div>
    <div class="card chat-window">
      <div class="chat-messages" id="chat-messages"></div>
      <div class="chat-input-row">
        <input class="input" id="chat-input" placeholder="Say something nice…" maxlength="300">
        <button class="btn primary" id="chat-send">Send</button>
      </div>
    </div>
    <p class="tiny muted mt8">Be kind! Messages are filtered and can be reported to moderators. Rate limit: 1 message / 3 seconds.</p>`;

  const listEl = el.querySelector('#chat-messages');
  const inputEl = el.querySelector('#chat-input');
  let lastSent = 0;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  let cloudMode = false;
  let cloudPid = null;
  if (window.Cloud) {
    cloudMode = await Cloud.active();
    if (cloudMode) cloudPid = await Cloud.profileId();
  }

  function draw() {
    const msgs = cloudMode ? (Cloud.cachedMessages()) : D.getMessages();
    listEl.innerHTML = msgs.length
      ? msgs.map(m => {
        const mine = cloudMode ? (m.user_id === cloudPid) : (m.user_id === session.id);
        const who = cloudMode ? (m.sender || 'User') : (D.getProfileByUser(m.user_id)?.username || 'User');
        return `<div class="chat-msg ${mine ? 'mine' : ''}">
          <div class="msg-meta">${esc(who)} · ${D.fmtAgo(m.ts)}</div>
          <div>${esc(m.text)}</div>
          ${!mine ? `<button class="btn ghost tiny" data-report="${m.id}" style="margin-top:4px;padding:1px 6px">Report</button>` : ''}
        </div>`;
      }).join('')
      : '<div class="empty-state">No messages yet. Be the first to say something.</div>';
    listEl.scrollTop = listEl.scrollHeight;
    listEl.querySelectorAll('[data-report]').forEach(b => {
      b.addEventListener('click', async () => {
        if (await confirmDialog('Report this message to moderators?')) {
          D.addAudit({ action: 'message_report', details: { message_id: b.dataset.report, reporter: session.id } });
          toast('Reported. A moderator will review it.');
        }
      });
    });
  }

  function send() {
    const text = inputEl.value.trim();
    if (!text) return;
    if (Date.now() - lastSent < 3000) { toastError('Slow down! Wait a few seconds between messages.'); return; }
    lastSent = Date.now();
    D.insertMessage({ id: D.uidPrefixed('m'), user_id: session.id, text: clean(text), ts: D.nowISO() });
    inputEl.value = '';
    draw();
  }

  el.querySelector('#chat-send').addEventListener('click', send);
  inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });

  draw();
  // cloud mode: hydrate from Supabase and poll; local mode: poll the local store
  if (cloudMode) {
    const cloudDraw = async () => { await Cloud.fetchMessages(); if (document.contains(listEl)) draw(); };
    cloudDraw();
    var poll = setInterval(cloudDraw, 4000);
  } else {
    var poll = setInterval(draw, 3000);
  }
  const obs = new MutationObserver(() => { if (!document.contains(listEl)) { clearInterval(poll); obs.disconnect(); } });
  obs.observe(document.body, { childList: true, subtree: false });
}
