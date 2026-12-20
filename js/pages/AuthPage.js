// Authentication page: login, register, password reset (Supabase when configured).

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
          <div class="field" data-only="register"><label>Username</label><input class="input" name="username" placeholder="CoolPlayer123"></div>
          <div class="field"><label>Email</label><input class="input" type="email" name="email" placeholder="you@example.com"></div>
          <div class="field"><label>Password</label><input class="input" type="password" name="password" placeholder="••••••••" minlength="6"></div>
          <button class="btn primary" type="submit" style="width:100%" id="auth-submit">Log in</button>
        </form>
        <div class="row-between mt16">
          <button class="btn ghost sm" id="forgot-btn">Forgot password?</button>
        </div>
        <p class="tiny muted mt16" style="text-align:center">
          ${usingSupabase ? 'Accounts are secured by Supabase Auth.' : 'Local mode: accounts are stored on this device only. Connect Supabase in docs/SETUP.md for shared accounts.'}
        </p>
      </div>
    </div>`;

  let mode = 'login';
  const form = el.querySelector('#auth-form');
  const submit = el.querySelector('#auth-submit');

  el.querySelectorAll('.tab').forEach(t => {
    t.addEventListener('click', () => {
      el.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      mode = t.dataset.tab;
      submit.textContent = mode === 'login' ? 'Log in' : 'Create account';
      form.querySelectorAll('[data-only]').forEach(f => f.classList.toggle('hidden', mode !== 'register'));
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    submit.disabled = true;
    try {
      if (usingSupabase) {
        // Real Supabase auth
        if (mode === 'register') {
          const res2 = await supabase.signUp({ email: data.email, password: data.password, username: data.username });
          if (res2.error) throw res2.error;
          if (res2.data?.session) {
            // email confirmation disabled: the session comes back immediately
            const u = res2.data.session.user;
            setSessionUser({ id: u.id, email: u.email, username: u.user_metadata?.username || u.email.split('@')[0] });
            if (window.Cloud) { try { await Cloud.pull(); } catch (e) {} }
            toastSuccess('Welcome to Coin Swap!');
            location.hash = '';
            window.dispatchEvent(new Event('coinswap:refresh'));
            return;
          }
          toastSuccess('Account created! You can now log in.');
          submit.disabled = false;
          return;
        }
        const { data: res, error } = await supabase.signInWithPassword({ email: data.email, password: data.password });
        if (error) throw error;
        setSessionUser({ id: res.user.id, email: res.user.email, username: res.user.user_metadata?.username || res.user.email.split('@')[0] });
        if (window.Cloud) { try { await Cloud.pull(); } catch (e) {} }
      } else {
        // Local mode
        if (mode === 'register') {
          const { user, error } = localSignUp(data);
          if (error) throw new Error(error);
          setSessionUser({ id: user.id, email: user.email, username: user.username });
        } else {
          const { user, error } = localSignIn(data);
          if (error) throw new Error(error);
          setSessionUser({ id: user.id, email: user.email, username: user.username });
        }
      }
      toastSuccess('Welcome to Coin Swap!');
      location.hash = '';
      const evt = new Event('coinswap:refresh');
      window.dispatchEvent(evt);
    } catch (err) {
      toastError(err.message || 'Something went wrong');
    } finally {
      submit.disabled = false;
    }
  });


  el.querySelector('#forgot-btn').addEventListener('click', async () => {
    const email = form.querySelector('[name="email"]').value.trim();
    if (!email) { toastError('Enter your email first'); return; }
    const res = await supabase.resetPasswordForEmail(email);
    if (res?.error) toastError(res.error.message);
    else toastSuccess('Password reset email sent (requires Supabase mode)');
  });
}
