// Authentication page: login (email OR username), register (name + optional
// referral code), password reset. Supabase-backed; respects signup lockdown.

CSPages['auth'] = async function (el) {
  const sb = await getSupabase();
  const usingSupabase = !!sb;

  el.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-card card">
        <div class="auth-logo logo-mark">${window.logoMark ? logoMark(44) : icon("coin", 26)}</div>
        <h1 style="text-align:center">Coin Swap</h1>
        <p class="muted" style="text-align:center;margin-bottom:1rem">Play games. Earn coins. Trade with friends.</p>
        <div class="tabs">
          <button class="tab active" data-tab="login">Log in</button>
          <button class="tab" data-tab="register">Register</button>
        </div>
        <form id="auth-form" novalidate>
          <div class="field"><label>Email or username</label><input class="input" name="identifier" placeholder="you@example.com or your username" autocomplete="username"></div>
          <div class="field hidden" data-only="register"><label>Username</label><input class="input" name="username" placeholder="CoolPlayer123" maxlength="20"></div>
          <div class="field hidden" data-only="register"><label>Name</label><input class="input" name="name" placeholder="Alex" maxlength="24"></div>
          <div class="field"><label>Password</label><input class="input" type="password" name="password" placeholder="••••••••••" minlength="1"></div>
          <div class="field hidden" data-only="register"><label>Referral code <span class="muted tiny">(optional)</span></label><input class="input" name="referral" placeholder="e.g. A3F9KQ" maxlength="15"></div>
          <button class="btn primary" type="submit" style="width:100%" id="auth-submit">Log in</button>
        </form>
        <div class="row-between mt16">
          <button class="btn ghost sm" id="forgot-btn">Forgot password?</button>
        </div>
        <p class="tiny muted mt16" style="text-align:center">
          ${usingSupabase
            ? '<div class="conn-chip" style="margin:0 auto .4rem;display:flex;justify-content:center"><span class="conn-dot online"></span>Online Mode</div>'
            : '<div class="conn-chip" style="margin:0 auto .4rem;display:flex;justify-content:center"><span class="conn-dot offline"></span>Offline Mode</div>'}
        </p>
      </div>
    </div>`;

  let mode = 'login';
  const form = el.querySelector('#auth-form');
  const submit = el.querySelector('#auth-submit');

  // referral share links: ?ref=CODE (the SVG build reads the parent URL,
  // plain index.html reads its own) — prefill the register field
  (function prefillRef() {
    let ref = '';
    try { ref = new URLSearchParams(location.search).get('ref') || ''; } catch (e) {}
    if (!ref) {
      try { ref = new URLSearchParams(window.parent.location.search).get('ref') || ''; } catch (e2) {}
    }
    if (!ref) { try { ref = sessionStorage.getItem('cs.ref') || ''; } catch (e3) {} }
    if (ref) {
      ref = ref.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 15);
      if (ref) {
        try { sessionStorage.setItem('cs.ref', ref); } catch (e4) {}
        const rf = form.querySelector('[name="referral"]');
        if (rf) rf.value = ref;
        const submitBtn = el.querySelector('[data-tab="register"]');
        if (submitBtn) submitBtn.click();
        toastSuccess('Referral code ' + ref + ' applied!');
      }
    }
  })();

  el.querySelectorAll('.tab').forEach(t => {
    t.addEventListener('click', () => {
      el.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      mode = t.dataset.tab;
      submit.textContent = mode === 'login' ? 'Log in' : 'Create account';
      form.querySelectorAll('[data-only]').forEach(f => f.classList.toggle('hidden', mode !== 'register'));
      form.querySelector('[name="identifier"]').previousElementSibling.textContent =
        mode === 'login' ? 'Email or username' : 'Email';
      if (mode === 'register') form.querySelector('[name="identifier"]').placeholder = 'you@example.com';
      else form.querySelector('[name="identifier"]').placeholder = 'you@example.com or your username';
    });
  });

  async function enterApp(user, opts) {
    opts = opts || {};
    if (window.Cloud) { try { await Cloud.pull(); } catch (e) {} }
    // signup lockdown: a pending account must not enter the app
    if (window.EIdentity) {
      const p = D.getProfileByUser(user.id);
      if (p && p.status === 'pending') {
        renderPendingGate();
        return true;
      }
    }
    if (!opts.silent) toastSuccess(opts.welcome || 'Welcome to Coin Swap!');
    return false;
  }

  function renderPendingGate() {
    const appEl = document.getElementById('app');
    appEl.innerHTML = `
      <div class="auth-wrap"><div class="auth-card card" style="text-align:center">
        <div class="auth-logo logo-mark">${window.logoMark ? logoMark(44) : ''}</div>
        <h1 style="margin-bottom:.4rem">Approval needed</h1>
        <p class="muted" style="margin-bottom:.6rem">Coin Swap is currently in <b>signup lockdown</b>.<br>
        Your account was created successfully but is waiting for approval from an administrator.</p>
        <div class="card mb16" style="background:rgba(255,159,67,.08);border-color:rgba(255,159,67,.4);text-align:left">
          <div class="row">${icon('lock', 16)}<span class="small">You will be able to play as soon as an admin approves your account. Try logging in again later.</span></div>
        </div>
        <button class="btn ghost" id="gate-logout">Log out</button>
      </div></div>`;
    appEl.querySelector('#gate-logout').addEventListener('click', async () => {
      await supabase.signOut().catch(() => {});
      clearSession();
      location.reload();
    });
  }
  window.__renderPendingGate = renderPendingGate;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    submit.disabled = true;
    submit.textContent = mode === 'login' ? 'Logging in…' : 'Creating account…';
    try {
      if (usingSupabase) {
        if (mode === 'register') {
          if (!data.identifier || !data.username || !data.name || !data.password) throw new Error('All fields are required');
          // intentionally simple password rules — only the provider's floor applies
          if (data.password.length < 6) throw new Error('Password must be at least 6 characters');
          const res2 = await supabase.signUp({ email: data.identifier.trim(), password: data.password, username: data.username.trim(), name: data.name.trim(), referral: (data.referral || '').trim() });
          if (res2.error) throw res2.error;
          if (res2.data?.session) {
            const u = res2.data.session.user;
            setSessionUser({ id: u.id, email: u.email, username: u.user_metadata?.username || u.email.split('@')[0] });
            const gated = await enterApp(u, { welcome: 'Welcome to Coin Swap!' });
            if (!gated) { location.hash = ''; window.dispatchEvent(new Event('coinswap:refresh')); }
            return;
          }
          toastSuccess('Account created! You can now log in.');
          submit.disabled = false;
          return;
        }
        // login: email OR username
        let email = (data.identifier || '').trim();
        if (email && !email.includes('@')) {
          const lookup = await Cloud.loginLookup(email);
          if (lookup.error) throw new Error(lookup.error);
          email = lookup.email;
        }
        const { data: res, error } = await supabase.signInWithPassword({ email, password: data.password });
        if (error) throw error;
        setSessionUser({ id: res.user.id, email: res.user.email, username: res.user.user_metadata?.username || res.user.email.split('@')[0] });
        // security history: record this login (time + IP) server-side
        Cloud.myIp().then(ip => Cloud.logAuth('login', ip)).catch(() => {});
        const gated = await enterApp(res.user);
        if (!gated) {
          Cloud.log('login', 'Signed in', res.user.email, 'auth').catch(() => {});
          location.hash = '';
          window.dispatchEvent(new Event('coinswap:refresh'));
        }
      } else {
        // Local mode (offline fallback)
        if (mode === 'register') {
          // NOTE: the form field is named `identifier` — map it to email here
          const { user, error } = localSignUp({ email: data.identifier, password: data.password, username: data.username, name: data.name });
          if (error) throw new Error(error);
          setSessionUser({ id: user.id, email: user.email, username: user.username });
        } else {
          const ident = (data.identifier || '').toLowerCase();
          let user = D.getUserByEmail(ident);
          if (!user) {
            const byName = D.getUserByUsername(ident);
            if (byName) user = byName;
          }
          if (!user || user.password !== data.password) throw new Error('Invalid credentials');
          setSessionUser({ id: user.id, email: user.email, username: user.username });
        }
        toastSuccess('Welcome to Coin Swap!');
        location.hash = '';
        window.dispatchEvent(new Event('coinswap:refresh'));
      }
    } catch (err) {
      toastError(err.message || 'Something went wrong');
    } finally {
      submit.disabled = false;
      submit.textContent = mode === 'login' ? 'Log in' : 'Create account';
    }
  });

  // forgot password → security-question flow (no email needed)
  el.querySelector('#forgot-btn').addEventListener('click', async () => {
    const identifier = prompt('Enter your username or email:');
    if (!identifier || !identifier.trim()) return;
    let qres;
    try {
      const sb2 = await getSupabase();
      const { data, error } = await sb2.rpc('app_forgot_question', { p_identifier: identifier.trim() });
      if (error) { toastError(error.message); return; }
      qres = data;
    } catch (e) { toastError(e.message); return; }
    if (!qres || qres.ok === false) {
      toastError(qres && qres.reason === 'not_set_up'
        ? 'No security question is set up on that account. Set one up in Settings → Security while logged in.'
        : 'Could not look up that account.');
      return;
    }
    const answer = prompt(qres.question);
    if (answer === null) return;
    if (!answer.trim()) { toastError('Enter your answer'); return; }
    const newPw = prompt('Answer accepted! Enter your NEW password (leave empty to cancel without changing):');
    if (newPw === null || newPw === '') { toast('Security answer verified — no password change made.'); return; }
    try {
      const sb2 = await getSupabase();
      const { data, error } = await sb2.rpc('app_forgot_reset', { p_identifier: identifier.trim(), p_answer: answer, p_new_password: newPw });
      if (error) { toastError(error.message); return; }
      toastSuccess('Password changed! Log in with your new password.');
    } catch (e) { toastError(e.message); }
  });
};
