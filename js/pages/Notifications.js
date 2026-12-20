// Notifications: list, mark read, mark all read.

CSPages['notifications'] = async function (el) {
  const session = getSessionUser();
  if (!session) { el.innerHTML = '<div class="empty-state">Please log in.</div>'; return; }
  const notifs = D.getNotifications(session.id);
  const unread = notifs.filter(n => !n.read).length;

  el.innerHTML = `
    <div class="page-header">
      <div class="page-title">Notifications</div>
      <button class="btn ghost sm" id="mark-all" ${unread ? '' : 'disabled'}>Mark all read (${unread})</button>
    </div>
    <div class="card" style="padding:0">
      ${notifs.length ? notifs.map(n => `
        <div class="notif-row ${n.read ? '' : 'unread'}">
          ${n.read ? '' : '<div class="notif-dot"></div>'}
          <div class="grow">
            <div class="small ${n.read ? 'muted' : ''}">${n.text}</div>
            <div class="tiny muted">${D.fmtAgo(n.ts)}</div>
          </div>
          ${n.read ? '' : `<button class="btn ghost sm" data-read="${n.id}">${icon('check', 14)}</button>`}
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
  el.querySelector('#mark-all')?.addEventListener('click', () => {
    D.markAllRead(session.id);
    toastSuccess('All notifications marked as read');
    render(el);
    window.dispatchEvent(new Event('coinswap:refresh'));
  });
}
