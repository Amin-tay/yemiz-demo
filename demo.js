// Demo shell: routes on the hash, swaps captured pages in, mounts the live components, and keeps the
// visitor / customer / manager / guest views apart. Nothing is sent anywhere.
{
  const page = document.getElementById('yz-page');
  const demo = document.getElementById('yz-demo');
  const panel = document.getElementById('yz-panel');
  const pill = document.getElementById('yz-pill');
  const toastEl = document.getElementById('yz-toast');
  const ROLE_NAME = { v: 'بازدیدکننده', c: 'مشتری', o: 'مدیر کافه' };
  const ROLE_START = { v: '/', c: '/reservations', o: '/admin' };
  const NOT_SAVED = 'این نسخه‌ی نمایشی است و تغییرها ذخیره نمی‌شوند.';
  const store = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode: state lasts for this page only */ } },
  };

  let site = null;
  let role = store.get('yz-role') || 'v';
  let after = {};
  try { after = JSON.parse(store.get('yz-after') || '{}'); } catch (e) { after = {}; }
  let cur = { role: 'v', key: '/', search: '' };
  let pending = null;
  let cleanup = null;
  const cache = new Map();

  let toastTimer = 0;
  function toast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('on'), 4200);
  }

  const split = (href) => {
    const u = new URL(href, 'https://demo.local');
    return { path: u.pathname.replace(/\/$/, '') || '/', search: u.search };
  };
  const lookup = (r, path, search) => {
    const P = site.pages[r] || {};
    if (search && P[path + search]) return path + search;
    return P[path] ? path : null;
  };

  // Where an address leads for the current view: its own page, sign-in for a visitor, or another view's page.
  function resolve(href, opts) {
    const { path, search } = split(href);
    let key = lookup(role, path, search);
    if (key) return { role, key, search };
    if (role === 'v' && !opts.anyView && lookup('c', path, search)) return resolve('/login?next=' + encodeURIComponent(path + search), opts);
    for (const r of ['c', 'o', 'v']) {
      if (r !== role && (key = lookup(r, path, search))) return { role: r, key, search, switched: true };
    }
    return null;
  }

  function go(href, opts = {}) {
    const t = resolve(href, opts);
    if (!t) {
      toast(href.startsWith('/api/') ? 'دریافت فایل در نسخه‌ی نمایشی ممکن نیست.' : 'این صفحه در نسخه‌ی نمایشی نیست.');
      return;
    }
    if (t.switched) toast(`این صفحه از دید ${ROLE_NAME[t.role]} است.`);
    pending = t;
    const id = site.idOf[t.key];
    if (location.hash.slice(1) === id) {
      pending = null;
      render(t);
    } else if (opts.replace) {
      location.replace('#' + id);
    } else {
      location.hash = id;
    }
  }

  function fromHash() {
    const id = decodeURIComponent(location.hash.slice(1)) || 'home';
    const key = site.routes[id];
    if (pending && site.idOf[pending.key] === id) {
      const t = pending;
      pending = null;
      return render(t);
    }
    pending = null;
    if (!key) return render({ role, key: lookup(role, '/', '') ? '/' : ROLE_START[role], search: '' });
    const t = resolve(key, { anyView: true });
    if (t) render(t);
  }

  async function load(file) {
    if (!cache.has(file)) {
      cache.set(file, fetch('pages/' + file).then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      }));
    }
    return cache.get(file);
  }

  let seq = 0;
  async function render(t, opts = {}) {
    const mine = ++seq;
    const entry = site.pages[t.role][t.key];
    if (!entry) return;
    const base = t.key.split('?')[0];
    const file = (after[base] && entry[after[base]]) || entry.f;
    let data;
    try {
      data = await load(file);
    } catch (e) {
      cache.delete(file);
      toast('بارگذاری این صفحه نشد؛ دوباره امتحان کنید.');
      return;
    }
    if (mine !== seq) return;
    if (cleanup) { cleanup(); cleanup = null; }
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    role = t.role;
    store.set('yz-role', role);
    cur = { role: t.role, key: t.key, search: t.search || '' };
    page.innerHTML = data.html;
    if (data.b) document.body.className = data.b;
    document.title = data.t || document.title;
    try {
      cleanup = window.YemizIslands ? window.YemizIslands.mount(page, data.i || [], cur.search) : null;
    } catch (e) {
      cleanup = null;
    }
    syncPanel();
    if (!opts.keepScroll) window.scrollTo(0, 0);
    place();
  }

  // The badge sits above any bar the page pins to the bottom of the screen.
  function place() {
    let off = 16;
    for (const el of page.querySelectorAll('.fixed')) {
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' && cs.bottom === '0px' && el.offsetHeight) off = Math.max(off, el.offsetHeight + 12);
    }
    demo.style.bottom = off + 'px';
  }
  let placeTimer = 0;
  new MutationObserver(() => { clearTimeout(placeTimer); placeTimer = setTimeout(place, 120); }).observe(page, { childList: true, subtree: true });
  window.addEventListener('resize', place);

  function syncPanel() {
    const onGuest = cur.key.startsWith('/i/');
    document.getElementById('yz-role').textContent = onGuest ? 'مهمان دعوت‌شده' : ROLE_NAME[role];
    for (const b of panel.querySelectorAll('[data-role]')) {
      b.setAttribute('aria-pressed', String(onGuest ? b.dataset.role === 'g' : b.dataset.role === role && !onGuest));
    }
  }
  function openPanel(open) {
    panel.hidden = !open;
    pill.setAttribute('aria-expanded', String(open));
    if (!open) store.set('yz-seen', '1');
  }
  pill.addEventListener('click', () => openPanel(panel.hidden));
  document.getElementById('yz-close').addEventListener('click', () => { openPanel(false); pill.focus(); });
  document.getElementById('yz-reset').addEventListener('click', () => {
    after = {};
    store.set('yz-after', '{}');
    try { sessionStorage.removeItem('yemiz.booking-cart'); } catch (e) { /* nothing saved */ }
    role = 'v';
    openPanel(false);
    go('/');
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-role]');
    if (!b) return;
    const r = b.dataset.role;
    openPanel(false);
    if (r === 'g') { role = 'v'; go('/i/' + site.ids.guestToken); return; }
    role = r;
    go(ROLE_START[r]);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { openPanel(false); pill.focus(); }
  });

  // Links, the phone menu, and buttons that only the real server could answer.
  document.addEventListener('click', (e) => {
    if (e.target.closest('#yz-demo')) return;
    const a = e.target.closest('a[href]');
    if (a) {
      const href = a.getAttribute('data-yz') || a.getAttribute('href');
      if (href.startsWith('/')) {
        e.preventDefault();
        go(href);
      } else if (href.startsWith('#')) {
        e.preventDefault();
        const el = document.getElementById(decodeURIComponent(href.slice(1)));
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    if (e.target.closest('[data-island]')) return;
    const menuBtn = e.target.closest('button[aria-haspopup="dialog"]');
    const dialog = menuBtn && menuBtn.parentElement.querySelector('dialog');
    if (dialog) { dialog.showModal(); return; }
    const open = e.target.closest('dialog[open]');
    if (open && (e.target === open || e.target.closest('button[aria-label="بستن منو"]'))) { open.close(); return; }
    const btn = e.target.closest('button');
    if (btn && btn.type !== 'submit' && !btn.disabled) toast('در نسخه‌ی نمایشی این دکمه کار نمی‌کند.');
  }, true);

  document.addEventListener('submit', (e) => {
    const f = e.target;
    if (f.closest('[data-island]') || f.closest('#yz-demo')) return;
    e.preventDefault();
    if ((f.getAttribute('method') || 'get').toLowerCase() === 'get' && !f.querySelector('[name^="$ACTION"]')) {
      const action = f.getAttribute('action') || cur.key.split('?')[0];
      const q = new URLSearchParams(new FormData(f)).toString();
      const { path, search } = split(action + (q ? '?' + q : ''));
      if (lookup(role, path, search) === path + search) { go(path + search); return; }
      toast('جستجو و فیلتر در نسخه‌ی نمایشی کار نمی‌کند.');
      return;
    }
    toast(NOT_SAVED);
  }, true);

  window.YemizDemo = {
    go,
    // A refresh right after a push belongs to the page being opened, which renders fresh anyway.
    refresh: () => { if (!pending) render(cur, { keepScroll: true }); },
    params: () => cur.search,
    path: () => cur.key.split('?')[0],
    role: () => role,
    setRole: (r) => { role = r; store.set('yz-role', r); syncPanel(); },
    get ids() { return site.ids; },
    apiGet: (p) => {
      for (const r of [role, 'c', 'v', 'o']) if (site.api[r] && p in site.api[r]) return site.api[r][p];
      return undefined;
    },
    markAfter: (p, variant = 'after') => { after[p] = variant; store.set('yz-after', JSON.stringify(after)); },
    toast,
  };

  fetch('site.json')
    .then((r) => r.json())
    .then((s) => {
      site = s;
      window.addEventListener('hashchange', fromHash);
      fromHash();
      if (!store.get('yz-seen')) openPanel(true);
    })
    .catch(() => toast('بارگذاری نسخه‌ی نمایشی کامل نشد؛ صفحه را دوباره باز کنید.'));
}
