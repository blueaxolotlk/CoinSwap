// Notifications: list, mark read, mark all read, delete (v5.6).
// Deleting removes the notification from the site AND the cloud.

CSPages['notifications'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const notifs = D.getNotifications(session.id);
  const unread = notifs.filter(n => !n.read).length;

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Notifications</div>
      <div class="row" style="gap:8px">
        <button class="btn ghost sm" id="mark-all" ${unread ? '' : 'disabled'}>Mark all read (${unread})</button>
        <button class="btn danger sm" id="clear-all" ${notifs.length ? '' : 'disabled'}>Delete all</button>
      </div>
    </div>
    <div class="card" style="padding:0">
      ${notifs.length ? notifs.map(n => `
        <div class="notif-row ${n.read ? '' : 'unread'}">
          ${n.read ? '' : '<div class="notif-dot"></div>'}
          <div class="grow">
            <div class="small ${n.read ? 'muted' : ''}">${n.text}</div>
            <div class="tiny muted">${D.fmtAgo(n.ts)}</div>
          </div>
          ${n.read ? '' : `<button class="btn ghost sm" data-read="${n.id}" title="Mark read">${icon('check', 14)}</button>`}
          <button class="btn ghost sm" data-del="${n.id}" title="Delete notification">${icon('x', 14)}</button>
        </div>`).join('')
      : '<div class="empty-state">No notifications yet.</div>'}
    </div>`;

  el.querySelectorAll('[data-read]').forEach(b => {
    b.addEventListener('click', () => {
      D.markNotificationRead(b.dataset.read);
      render(el);
      window.dispatchEvent(new Event('coinswap:refresh'));
    });
  });

  async function deleteOne(id) {
    D.deleteNotification(id);
    // remove from the cloud too (fire and forget)
    if (window.Cloud) {
      const cloudId = String(id).replace(/^cn-/, '');
      if (/^[0-9a-f-]{36}$/i.test(cloudId)) Cloud.deleteNotification(cloudId).catch(() => {});
    }
    render(el);
    window.dispatchEvent(new Event('coinswap:refresh'));
  }

  el.querySelectorAll('[data-del]').forEach(b => {
    b.addEventListener('click', () => deleteOne(b.dataset.del));
  });

  el.querySelector('#clear-all')?.addEventListener('click', async () => {
    if (!confirm('Delete ALL notifications? This cannot be undone.')) return;
    // server-side wipe (cloud) + local wipe — both stay in sync
    if (window.Cloud) {
      const r = await Cloud.clearAllNotifications();
      if (r && r.error) toastError(r.error);
    }
    for (const n of D.getNotifications(session.id)) {
      D.deleteNotification(n.id);
      if (window.Cloud) {
        const cloudId = String(n.id).replace(/^cn-/, '');
        if (/^[0-9a-f-]{36}$/i.test(cloudId)) Cloud.deleteNotification(cloudId).catch(() => {});
      }
    }
    toastSuccess('All notifications deleted');
    render(el);
    window.dispatchEvent(new Event('coinswap:refresh'));
  });

  el.querySelector('#mark-all')?.addEventListener('click', () => {
    D.markAllRead(session.id);
    toastSuccess('All notifications marked as read');
    render(el);
    window.dispatchEvent(new Event('coinswap:refresh'));
  });
}
