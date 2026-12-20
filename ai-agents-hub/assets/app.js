/* AI Agents Hub — واجهة الأدمن للوكلاء الثلاثة (بريد · تقارير · جداول) مربوطة بـ n8n عبر Webhook واحد */
(function () {
  'use strict';
  const EXCELJS_URL = new URL('assets/vendor/exceljs.min.js', document.baseURI).href;
  const DEFAULT_WEBHOOK = 'https://zyxt.app.n8n.cloud/webhook/ai-hub'; // ضع رابط Production Webhook هنا ليعمل الموقع مباشرة، أو أدخله من الإعدادات
  const LS_SETTINGS = 'aihub.settings.v1';
  const SS_SESSION = 'aihub.session.v1';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const app = $('#app');
  const layer = $('#layer');

  // ---------- helpers ----------
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const miss = (v) => esc(v).replace(/\[MISSING_DATA[^\]]*\]/g, (m) => '<span class="m">' + m + '</span>');
  const fmtNum = (n, d = 2) => (typeof n === 'number' && isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: d }) : '—');
  const fmtVal = (n, unit) => {
    if (typeof n !== 'number') return '<span class="m">لا توجد بيانات</span>';
    if (unit === '%') return fmtNum(n, 1) + '%';
    return fmtNum(n) + (unit ? ' <small>' + esc(unit) + '</small>' : '');
  };
  const pct = (n) => (typeof n === 'number' ? (n > 0 ? '+' : '') + n.toFixed(1) + '%' : '—');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const storage = {
    get(k, s) { try { return JSON.parse((s || localStorage).getItem(k)) || null; } catch (e) { return null; } },
    set(k, v, s) { try { (s || localStorage).setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } },
    del(k, s) { try { (s || localStorage).removeItem(k); } catch (e) { /* noop */ } },
  };
  const settings = () => Object.assign({ webhook: DEFAULT_WEBHOOK }, storage.get(LS_SETTINGS) || {});
  const session = () => storage.get(SS_SESSION, sessionStorage);
  const isDemo = () => !settings().webhook;
  const LS_ACT = 'aihub.activity.v1';
  const activity = () => storage.get(LS_ACT) || [];
  function logAct(agent, title, status) {
    const a = activity(); a.unshift({ agent, title: String(title || '').slice(0, 120), status, t: Date.now() });
    storage.set(LS_ACT, a.slice(0, 40));
  }
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'الآن' : m < 60 ? 'قبل ' + m + ' د' : m < 1440 ? 'قبل ' + Math.round(m / 60) + ' س' : new Date(t).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn'); };

  const ICON = {
    mail: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><path d="m3.5 6 8.5 7 8.5-7"/>',
    report: '<path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M9.5 17v-3M12.5 17v-5M15.5 17v-2"/>',
    sheet: '<rect x="3.5" y="4" width="17" height="16" rx="1.5"/><path d="M3.5 9h17M3.5 14h17M9 4v16"/>',
    home: '<path d="M4 11 12 4l8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.5a.5.5 0 0 1-.5-.5z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    out: '<path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15M10 8l-4 4 4 4M6 12h10"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    arrow: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>',
    send: '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    print: '<path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2"/><rect x="7" y="14" width="10" height="6"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
    shield: '<path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z"/><path d="m9 12 2 2 4-4"/>',
    alert: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4M12 17.5v.01"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    inbox: '<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5 5h14l2 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z"/>',
    tg: '<path d="m21 4-18 7 6 2 2 6 3-4 5 4z"/><path d="m9 13 8-6"/>',
  };
  const ic = (n) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (ICON[n] || '') + '</svg>';


  // ---------- illustrations (original SVG) ----------
  const ART = {
    email: `<svg viewBox="0 0 400 300" aria-hidden="true"><defs><linearGradient id="ea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE1EF"/><stop offset="1" stop-color="#FF9CCB"/></linearGradient><linearGradient id="eb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF7DB8"/><stop offset="1" stop-color="#C2337A"/></linearGradient><linearGradient id="ec" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C9D7FF"/><stop offset="1" stop-color="#7C9BFF"/></linearGradient></defs>
      <ellipse cx="200" cy="270" rx="150" ry="18" fill="#0B0A26" opacity=".45"/>
      <g transform="translate(70 120) rotate(-10)"><rect width="190" height="120" rx="18" fill="url(#ec)"/><path d="M8 14 95 72 182 14" fill="none" stroke="#4E6CD9" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></g>
      <g transform="translate(120 70) rotate(6)"><rect width="210" height="140" rx="20" fill="url(#ea)"/><rect y="118" width="210" height="22" rx="11" fill="#FF9CCB"/><path d="M10 16 105 84 200 16" fill="none" stroke="url(#eb)" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/></g>
      <g transform="translate(300 52)"><circle r="34" fill="#FFD45C"/><circle r="34" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="4"/><text y="13" text-anchor="middle" font-size="38" font-weight="800" fill="#7A4B00" font-family="Arial">3</text></g>
      <g fill="#fff" opacity=".9"><circle cx="60" cy="70" r="5"/><circle cx="350" cy="200" r="4"/><circle cx="90" cy="250" r="3"/></g></svg>`,
    report: `<svg viewBox="0 0 400 300" aria-hidden="true"><defs><linearGradient id="ra" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DCE3FF"/></linearGradient></defs>
      <ellipse cx="200" cy="272" rx="140" ry="16" fill="#0B0A26" opacity=".45"/>
      <g transform="translate(95 40) rotate(-4)"><rect width="200" height="230" rx="18" fill="url(#ra)"/><rect x="22" y="24" width="110" height="14" rx="7" fill="#1A1848"/><rect x="22" y="48" width="150" height="9" rx="4.5" fill="#B9C3EE"/>
        <rect x="26" y="150" width="28" height="56" rx="7" fill="#5B8CFF"/><rect x="66" y="118" width="28" height="88" rx="7" fill="#FF5FA8"/><rect x="106" y="134" width="28" height="72" rx="7" fill="#4BE3A0"/><rect x="146" y="98" width="28" height="108" rx="7" fill="#FFD45C"/>
        <rect x="22" y="74" width="156" height="9" rx="4.5" fill="#D5DBF5"/></g>
      <g transform="translate(300 90)"><circle r="46" fill="#5B8CFF"/><path d="M0 0 L0 -46 A46 46 0 0 1 43 16 Z" fill="#FF5FA8"/><circle r="18" fill="#1A1848"/></g>
      <g fill="#fff"><circle cx="70" cy="90" r="4"/><circle cx="340" cy="230" r="5"/></g></svg>`,
    sheet: `<svg viewBox="0 0 400 300" aria-hidden="true"><defs><linearGradient id="sa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E7FFF3"/><stop offset="1" stop-color="#A9F0CF"/></linearGradient></defs>
      <ellipse cx="200" cy="272" rx="150" ry="16" fill="#0B0A26" opacity=".45"/>
      <g transform="translate(70 60) skewY(-6)"><rect width="260" height="190" rx="18" fill="url(#sa)"/><rect width="260" height="38" rx="18" fill="#1E8A5C"/><rect y="20" width="260" height="18" fill="#1E8A5C"/>
        <g stroke="#7FD6B0" stroke-width="2.5"><path d="M0 80H260M0 120H260M0 160H260M70 38V190M140 38V190M200 38V190"/></g>
        <rect x="76" y="86" width="58" height="28" rx="6" fill="#FFD45C"/><rect x="146" y="126" width="48" height="28" rx="6" fill="#FF9CCB"/><text x="14" y="26" font-size="17" font-weight="800" fill="#fff" font-family="Arial">fx  =XLOOKUP</text></g>
      <g transform="translate(320 70)"><circle r="30" fill="#4BE3A0"/><path d="M-13 1 -3 11 15 -9" fill="none" stroke="#0E3B2C" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`,
    bot: `<svg viewBox="0 0 120 130" aria-hidden="true"><rect x="58" y="4" width="4" height="18" fill="#C9D7FF"/><circle cx="60" cy="6" r="6" fill="#FF5FA8"/><rect x="14" y="22" width="92" height="74" rx="22" fill="#E4E9FF"/><rect x="24" y="34" width="72" height="44" rx="14" fill="#1A1848"/><circle cx="46" cy="56" r="7" fill="#59D4FF"/><circle cx="74" cy="56" r="7" fill="#59D4FF"/><rect x="30" y="98" width="60" height="26" rx="10" fill="#8FA6FF"/></svg>`,
    plane: `<svg viewBox="0 0 140 110" aria-hidden="true"><path d="M8 52 130 6 96 100 66 70z" fill="#FFFFFF"/><path d="M66 70 130 6 58 96z" fill="#C9D7FF"/><path d="M66 70 58 96 78 80z" fill="#8FA6FF"/></svg>`,
  };

  function toast(msg, ms = 2600) {
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), ms);
  }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.html = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin"></span>' + esc(label || 'جارٍ التنفيذ…'); }
    else { btn.disabled = false; if (btn.dataset.html) btn.innerHTML = btn.dataset.html; }
  }
  function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const loadScript = (src) => new Promise((res, rej) => {
    if ($$('script').some((s) => s.src === src)) return res();
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('تعذّر تحميل مكتبة Excel — تحقق من الاتصال'));
    document.head.appendChild(s);
  });
  async function ensureExcel() { if (!window.ExcelJS) await loadScript(EXCELJS_URL); return window.ExcelJS; }

  // ---------- API ----------
  async function api(route, payload = {}, timeoutMs = 240000) {
    const s = settings(); const sess = session();
    if (!s.webhook) return demoApi(route, payload);
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(s.webhook, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
        body: JSON.stringify(Object.assign({ route, token: sess && sess.token }, payload)),
      });
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? 'انتهت مهلة الطلب — الوكيل يأخذ وقتاً أطول من المعتاد، حاول مرة أخرى' : 'تعذّر الوصول إلى n8n — تأكد من الرابط وأن الـ Workflow مفعّل (Active)');
    } finally { clearTimeout(timer); }
    let body = null; const text = await res.text();
    try { body = JSON.parse(text); } catch (e) { /* not json */ }
    if (res.status === 401 && route !== 'login') { logout(true); throw new Error((body && body.error) || 'انتهت الجلسة'); }
    if (!body) throw new Error('رد غير متوقع من n8n (' + res.status + ')' + (res.status === 404 ? ' — تأكد أن الـ Workflow مفعّل وأنك تستخدم Production URL' : ''));
    if (!body.ok) throw new Error(body.error || 'حدث خطأ غير معروف');
    return body;
  }
  async function demoApi(route, p) {
    await sleep(route === 'login' ? 400 : 1100);
    const D = window.DEMO;
    if (route === 'login') {
      if (p.username === 'admin' && p.password === 'demo') return { ok: true, token: 'demo', name: 'admin', company: 'شركة تجريبية' };
      throw new Error('في الوضع التجريبي: المستخدم admin وكلمة المرور demo');
    }
    if (route === 'ping') return { ok: true, company: 'شركة تجريبية', model: 'demo' };
    if (route === 'email_fetch') return { ok: true, data: { emails: D.inbox } };
    if (route === 'email_triage') {
      const id = p.email && p.email.message_id;
      return { ok: true, escalated: true, data: JSON.parse(JSON.stringify(D.triage[id] || D.triage['demo-1'])) };
    }
    if (route === 'email_draft' || route === 'email_send') {
      if (route === 'email_send' && /\[MISSING_DATA/.test(p.draft.body)) throw new Error('المسودة تحتوي [MISSING_DATA] — أكمل البيانات قبل الإرسال');
      return { ok: true, data: { action: route === 'email_send' ? 'sent' : 'drafted', to: p.draft.to, demo: true } };
    }
    if (route === 'report') return { ok: true, data: JSON.parse(JSON.stringify(D.report)) };
    if (route === 'sheet') return { ok: true, data: Object.assign(JSON.parse(JSON.stringify(D.sheet)), { quality_checks: [] }) };
    throw new Error('مسار غير معروف');
  }

  // ---------- router ----------
  const PAGES = {
    hub: { title: 'لوحة الإدارة', crumb: 'الرئيسية', icon: 'home' },
    email: { title: 'وكيل البريد والردود', crumb: 'الوكلاء', icon: 'mail', color: 'var(--c-email)' },
    report: { title: 'وكيل التقارير التنفيذية', crumb: 'الوكلاء', icon: 'report', color: 'var(--c-report)' },
    sheet: { title: 'وكيل الجداول والبيانات', crumb: 'الوكلاء', icon: 'sheet', color: 'var(--c-sheet)' },
  };
  function route() {
    const page = (location.hash.replace(/^#\/?/, '') || 'hub').split('?')[0];
    if (!session()) return renderLogin();
    if (!PAGES[page]) { location.hash = '#/hub'; return; }
    renderShell(page);
  }
  window.addEventListener('hashchange', route);
  function logout(expired) {
    storage.del(SS_SESSION, sessionStorage);
    if (expired) toast('انتهت الجلسة — سجّل الدخول من جديد');
    location.hash = '#/login'; renderLogin();
  }

  const skyTop = (navHtml) => `<div class="stars"></div><div class="cloud c1"></div><div class="cloud c2"></div><div class="cloud c3"></div>
      <nav class="topnav">${navHtml}</nav>`;
  // ---------- login ----------
  function renderLogin() {
    const demo = isDemo();
    document.title = 'تسجيل الدخول — مركز الوكلاء';
    app.innerHTML = `
    <header class="sky">
      ${skyTop(`<span class="pill-btn logo"><span class="dot"></span>مركز الوكلاء</span><span class="navgroup"></span>
        <span class="pill-btn hide-m"><span class="live-dot ${demo ? 'demo' : ''}"></span>${demo ? 'وضع تجريبي' : 'متصل بـ n8n'}</span>
        <button class="pill-btn" id="openSettings">${ic('gear')} إعدادات الربط</button>`)}
      <div class="hero-c"><div class="hello">أهلاً! هذا</div><div class="puffy">مركز الوكلاء</div>
        <p>ثلاثة وكلاء أذكياء للبريد والتقارير والجداول، مربوطون بـ n8n — ولا يُرسل شيء قبل اعتمادك.</p></div>
    </header>
    <main class="panel"><div class="panel-in">
      <div class="login-wrap"><form class="card login-card" id="loginForm" novalidate>
        <h2>تسجيل دخول الأدمن</h2>
        <p class="sub">${demo ? 'الوضع التجريبي: المستخدم <b style="color:var(--ink)">admin</b> وكلمة المرور <b style="color:var(--ink)">demo</b>' : 'أدخل بيانات الدخول المعرّفة في n8n'}</p>
        <div class="stack" style="gap:16px">
          <div><label class="lbl" for="u">اسم المستخدم</label><input class="field" id="u" name="username" autocomplete="username" required value="${demo ? 'admin' : ''}"></div>
          <div><label class="lbl" for="p">كلمة المرور</label><div class="pw"><input class="field" id="p" name="password" type="password" autocomplete="current-password" required>
            <button type="button" class="eye" aria-label="إظهار كلمة المرور" id="eye">${ic('eye')}</button></div></div>
        </div>
        <div class="form-err" id="loginErr" role="alert"></div>
        <button class="btn primary block" id="loginBtn" type="submit">دخول ${ic('arrow')}</button>
        <div class="secure-line">${ic('shield')} لا أسرار مخزنة في الموقع · الجلسة تنتهي بإغلاق المتصفح</div>
      </form></div>
      <div class="feature-row">
        <div class="card feature"><span class="em-ic" style="width:50px;height:50px;margin:0;border-radius:16px">${ic('mail')}</span><span><b>وكيل البريد</b><span>تصنيف، مسودات، تصعيد لتيليجرام</span></span></div>
        <div class="card feature"><span class="em-ic" style="width:50px;height:50px;margin:0;border-radius:16px;background:radial-gradient(circle at 35% 30%,#C9D7FF,#5B8CFF 55%,#2B3F9E)">${ic('report')}</span><span><b>وكيل التقارير</b><span>يومي إلى سنوي · PDF وWord</span></span></div>
        <div class="card feature"><span class="em-ic" style="width:50px;height:50px;margin:0;border-radius:16px;background:radial-gradient(circle at 35% 30%,#C8FFE6,#4BE3A0 55%,#1E6E62)">${ic('sheet')}</span><span><b>وكيل الجداول</b><span>Excel بالدوال الصحيحة</span></span></div>
      </div>
    </div></main>`;
    $('#eye').onclick = () => { const p = $('#p'); p.type = p.type === 'password' ? 'text' : 'password'; };
    $('#openSettings').onclick = openSettings;
    (demo ? $('#p') : $('#u')).focus();
    $('#loginForm').onsubmit = async (e) => {
      e.preventDefault();
      const u = $('#u').value.trim(), p = $('#p').value, err = $('#loginErr'), btn = $('#loginBtn');
      err.textContent = '';
      if (!u || !p) { err.textContent = 'أدخل اسم المستخدم وكلمة المرور'; return; }
      busy(btn, true, 'جارٍ التحقق…');
      try {
        const r = await api('login', { username: u, password: p }, 20000);
        storage.set(SS_SESSION, { token: r.token, name: r.name || u, company: r.company || '', demo: isDemo(), at: Date.now() }, sessionStorage);
        if (location.hash === '#/hub') route(); else location.hash = '#/hub';
      } catch (x) { err.textContent = x.message; busy(btn, false); }
    };
  }

  // ---------- settings ----------
  function openSettings() {
    const s = settings();
    layer.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="stT">
      <form class="card" id="stForm">
        <div class="card-h"><h3 id="stT">إعدادات الربط مع n8n</h3><span class="spacer"></span><button type="button" class="btn ghost sm" data-close aria-label="إغلاق">✕</button></div>
        <div class="card-b stack">
          <div><label class="lbl" for="wh">رابط الويب هوك <small>(Production URL من عقدة Webhook · AI Hub)</small></label>
            <input class="field mono" id="wh" placeholder="https://xxxx.app.n8n.cloud/webhook/ai-hub" value="${esc(s.webhook)}"></div>
          <p style="margin:0;color:var(--muted);font-size:13.5px">اتركه فارغاً لاستخدام الوضع التجريبي. الرابط يُحفظ في هذا المتصفح فقط.</p>
          <div class="form-err" id="stMsg"></div>
          <div class="actions"><button class="btn primary" type="submit">حفظ</button><button class="btn" type="button" data-close>إلغاء</button></div>
        </div>
      </form>
    </div>`;
    const close = () => { layer.innerHTML = ''; };
    $$('[data-close]', layer).forEach((b) => (b.onclick = close));
    $('.modal', layer).onclick = (e) => { if (e.target.classList.contains('modal')) close(); };
    $('#wh').focus();
    $('#stForm').onsubmit = (e) => {
      e.preventDefault();
      const v = $('#wh').value.trim();
      if (v && !/^https?:\/\/.+/i.test(v)) { $('#stMsg').textContent = 'الرابط يجب أن يبدأ بـ https://'; return; }
      storage.set(LS_SETTINGS, Object.assign(settings(), { webhook: v }));
      storage.del(SS_SESSION, sessionStorage);
      close(); toast(v ? 'تم الحفظ — سجّل الدخول ببيانات n8n' : 'تم التحويل إلى الوضع التجريبي');
      location.hash = '#/login'; renderLogin();
    };
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && layer.innerHTML) layer.innerHTML = ''; });

  // ---------- shell ----------
  const PAGE_DESC = {
    email: 'يقرأ Gmail، يصنّف الرسائل، يستخرج المهام والمواعيد، ويصيغ رداً ينتظر اعتمادك. الحالات المعقدة تُصعّد لجروب التيليجرام.',
    report: 'تقارير يومية وأسبوعية وشهرية وسنوية بمعايير الشركات الكبرى — تُصدَّر PDF وWord بتنسيق طباعي.',
    sheet: 'يصمم ملف Excel أو Google Sheets بالدوال المناسبة لنوع المدخل، مع الألوان والتحقق وفحص الأخطاء.',
  };
  function renderShell(page) {
    const meta = PAGES[page]; const sess = session(); const demo = isDemo();
    document.title = meta.title + ' — مركز الوكلاء';
    const NAVT = { hub: 'الرئيسية', email: 'البريد', report: 'التقارير', sheet: 'الجداول' };
    const nav = ['hub', 'email', 'report', 'sheet'].map((p) => `<a class="pill-btn" href="#/${p}" ${p === page ? 'aria-current="page"' : ''}>${NAVT[p]}</a>`).join('');
    const hero = page === 'hub'
      ? `<div class="hero-c"><div class="hello">مرحباً بك، هذه</div><div class="puffy">وكلاؤك</div>
          <p>ثلاثة وكلاء مدربون بقواعد صارمة: لا بيانات مختلقة، مخرجات JSON بمخطط ثابت، ولا إرسال قبل اعتمادك.</p></div>`
      : `<div class="page-hero"><span class="chip-ic">${ic(meta.icon)}</span><div class="puffy sm">${esc(meta.title.replace('وكيل ', ''))}</div><p>${PAGE_DESC[page]}</p></div>`;
    app.innerHTML = `
    <header class="sky" style="${page === 'hub' ? '' : 'padding-bottom:60px'}">
      ${skyTop(`<a class="pill-btn logo" href="#/hub"><span class="dot"></span>مركز الوكلاء</a><span class="navgroup">${nav}</span>
        <button class="pill-btn hide-m" id="sideSettings"><span class="live-dot ${demo ? 'demo' : ''}"></span>${demo ? 'تجريبي' : 'متصل'}</button>
        <button class="pill-btn" id="logoutBtn">${ic('out')} خروج</button>`)}
      ${hero}
    </header>
    <main class="panel">
      ${demo ? `<div class="banner">${ic('alert')}<div><b>وضع العرض التجريبي</b> — النتائج أمثلة جاهزة. لتشغيل الوكلاء فعلياً أضف رابط n8n من <a href="javascript:void 0" id="bSet">إعدادات الربط</a>.</div></div>` : ''}
      <div class="panel-in" id="page"></div>
      <footer class="foot"><span>© ${new Date().getFullYear()} ${esc(sess.company || 'AI Agents Hub')}</span><span>مدعوم بـ n8n · Webhooks · REST APIs</span></footer>
    </main>
    <nav class="mobile-nav" aria-label="التنقل">${['hub', 'email', 'report', 'sheet'].map((p) => `<a href="#/${p}" ${p === page ? 'aria-current="page"' : ''}>${ic(PAGES[p].icon)}${NAVT[p]}</a>`).join('')}</nav>`;
    $('#logoutBtn').onclick = () => logout(false);
    $('#sideSettings').onclick = openSettings;
    if ($('#bSet')) $('#bSet').onclick = openSettings;
    const body = document.createElement('div'); $('#page').appendChild(body);
    ({ hub: pageHub, email: pageEmail, report: pageReport, sheet: pageSheet })[page](body);
    window.scrollTo(0, 0);
  }

  // ---------- hub ----------
  function pageHub(el) {
    const acts = activity();
    const today = acts.filter((x) => new Date(x.t).toDateString() === new Date().toDateString());
    const cnt = (k) => today.filter((x) => x.agent === k).length;
    const STX = { done: 'مكتمل', escalated: 'مُصعّد لتيليجرام', approval: 'بانتظار الاعتماد', sent: 'أُرسل', error: 'خطأ' };
    const EMO = { email: '✉️', report: '📊', sheet: '📗' };
    const tile = (p, cls, big, title, sub, badge, unit) => `
      <a class="tile ${cls} ${big ? 'big' : ''}" href="#/${p}">
        <span class="badge">${badge}</span><span class="count">${cnt(p)} ${unit} اليوم</span>
        <div class="art">${ART[p]}</div>
        <div class="lab"><b>${title}</b><span>${sub}</span></div>
      </a>`;
    const logs = acts.slice(0, 3);
    el.innerHTML = `
      <div class="sec-row"><h3 class="sec-title">وكلاؤنا</h3><span class="spacer"></span><span class="status-pill"><span class="live-dot ${isDemo() ? 'demo' : ''}"></span><span id="connS">${isDemo() ? 'وضع تجريبي' : 'جارٍ الفحص…'}</span></span></div>
      <div class="bento">
        ${tile('email', 't-email', true, 'وكيل البريد', 'يصنّف ويستخرج المهام ويصيغ الرد — والمعقد يُصعّد لتيليجرام', '✉️ Gmail', 'رسالة')}
        ${tile('report', 't-report', false, 'وكيل التقارير', 'يومي · أسبوعي · شهري · سنوي — PDF وWord', '📊 تقارير', 'تقرير')}
        ${tile('sheet', 't-sheet', false, 'وكيل الجداول', 'Excel بالدوال المناسبة للمدخل وفحص الأخطاء', '📗 Excel', 'ملف')}
      </div>
      <div class="statement">
        <span class="float-l">${ART.bot}</span><span class="float-r">${ART.plane}</span>
        <h3>نبني وكلاء <span class="em">🤖</span> يشتغلون عنك بالليل والنهار <span class="em">🌙</span><br>وأنت تعتمد بضغطة <span class="em">✅</span></h3>
        <a class="btn light" href="#/email">ابدأ بالبريد ${ic('arrow')}</a>
      </div>
      <div class="sec-row"><h3 class="sec-title">سجل النشاط</h3><span class="spacer"></span>${acts.length ? '<button class="btn sm" id="clrAct">مسح السجل</button>' : ''}</div>
      <div class="logbook">
        ${logs.length ? logs.map((x) => `<div class="log tag-${x.agent}"><div class="top">${EMO[x.agent]}</div><div class="bd"><b>${esc(x.title)}</b><small>${esc(PAGES[x.agent].title)} · ${STX[x.status] || ''} · ${ago(x.t)}</small></div></div>`).join('')
          : `<div class="log empty-log"><div class="top">✨</div><div class="bd"><b>لا توجد نشاطات بعد</b><small>كل عملية يُنجزها وكيل تظهر هنا</small></div></div>
             <div class="log tag-email"><div class="top">✉️</div><div class="bd"><b>جرّب: حلّل رسالة بريد</b><small>وكيل البريد ← جلب غير المقروء</small></div></div>
             <div class="log tag-sheet"><div class="top">📗</div><div class="bd"><b>جرّب: صمّم ملف فواتير</b><small>وكيل الجداول ← تصميم الملف</small></div></div>`}
      </div>
      <div class="rules-row">
        <div class="rule"><b>لا اختلاق</b><span>كل حقل ناقص يُعلَّم بـ <code>[MISSING_DATA]</code></span></div>
        <div class="rule"><b>خصوصية</b><span>أدوار بدلاً من أسماء الموظفين</span></div>
        <div class="rule"><b>JSON صارم</b><span>مخطط ثابت + مسودة للمراجعة</span></div>
        <div class="rule"><b>اعتماد بشري</b><span>لا إرسال قبل <code>requires_approval</code></span></div>
      </div>`;
    if ($('#clrAct')) $('#clrAct').onclick = () => { storage.del(LS_ACT); pageHub(el); };
    if (!isDemo()) api('ping', {}, 15000).then((r) => { const n = $('#connS'); if (n) n.textContent = 'متصل · ' + (r.model || ''); })
      .catch(() => { const n = $('#connS'); if (n) n.textContent = 'غير متصل'; });
  }

  // ---------- EMAIL ----------
  const CAT = { urgent: ['عاجل', 'bad'], follow_up: ['متابعة', 'warn'], info: ['معلومة', 'info'], ignore: ['تجاهل', 'muted'], fraud: ['احتيال', 'bad'] };
  const REQ = { needs_decision: 'يحتاج قراراً', needs_clarification: 'يحتاج توضيحاً', needs_action: 'يحتاج إجراءً', informational: 'للعلم', none: 'لا إجراء' };
  const REL = { client: 'عميل', vendor: 'مورد', internal: 'داخلي', partner: 'شريك', government: 'جهة حكومية', unknown: 'غير معروف' };
  const emailState = { list: [], sel: null, result: null };

  function pageEmail(el) {
    el.innerHTML = `
    <div class="ws email">
      <div class="card">
        <div class="card-h">${ic('inbox')}<h3>صندوق الوارد</h3><span class="spacer"></span>
          <button class="btn sm" id="fetchBtn">${ic('refresh')} جلب غير المقروء</button></div>
        <div class="inbox" id="inbox"><div class="empty"><div class="em-ic">${ic('inbox')}</div><h4>لم يتم الجلب بعد</h4><div>اجلب الرسائل غير المقروءة من Gmail، أو الصق رسالة يدوياً.</div></div></div>
        <div style="padding:12px 16px;border-top:1px solid var(--line-2)"><button class="btn sm block" id="manualBtn">${ic('plus')} رسالة يدوية</button></div>
      </div>
      <div class="stack">
        <form class="card" id="mailForm">
          <div class="card-h">${ic('mail')}<h3>الرسالة</h3></div>
          <div class="card-b stack">
            <div class="grid g2">
              <div><label class="lbl" for="mFrom">من</label><input class="field" id="mFrom" placeholder="الاسم <email@domain.com>"></div>
              <div><label class="lbl" for="mSubj">الموضوع</label><input class="field" id="mSubj"></div>
            </div>
            <div><label class="lbl" for="mBody">نص الرسالة</label><textarea class="field" id="mBody" rows="7" placeholder="الصق نص الإيميل هنا…"></textarea></div>
            <details><summary style="cursor:pointer;font-size:13.5px;color:var(--muted)">سياق المحادثة السابق (اختياري)</summary>
              <textarea class="field" id="mThread" rows="4" style="margin-top:8px" placeholder="الرسائل السابقة في نفس السلسلة تساعد الوكيل على رد متسق"></textarea></details>
            <div class="form-err" id="mErr" role="alert" style="margin:0;min-height:0"></div>
            <div class="actions"><button class="btn primary" id="triageBtn" type="submit">${ic('spark')} تحليل وصياغة الرد</button>
              <span style="font-size:12.5px;color:var(--muted)">لا يُرسل شيء قبل اعتمادك</span></div>
          </div>
        </form>
        <div id="mailOut"></div>
      </div>
    </div>`;
    const fill = (m) => {
      $('#mFrom').value = m ? m.from : ''; $('#mSubj').value = m ? m.subject : ''; $('#mBody').value = m ? m.body : ''; $('#mThread').value = '';
    };
    const drawList = () => {
      const box = $('#inbox');
      if (!emailState.list.length) { box.innerHTML = '<div class="empty"><div class="em-ic">' + ic('inbox') + '</div><h4>لا توجد رسائل غير مقروءة</h4></div>'; return; }
      box.innerHTML = emailState.list.map((m, i) => `<button class="mail" role="option" aria-selected="${emailState.sel === i}" data-i="${i}">
        <div class="f">${esc(m.from)}</div><div class="s">${esc(m.subject)}</div><div class="p">${esc(m.snippet || '')}</div></button>`).join('');
      $$('.mail', box).forEach((b) => (b.onclick = () => {
        emailState.sel = +b.dataset.i; fill(emailState.list[emailState.sel]); drawList(); $('#mailOut').innerHTML = '';
        if (matchMedia('(max-width:1100px)').matches) $('#mailForm').scrollIntoView({ behavior: 'smooth' });
      }));
    };
    if (emailState.list.length) drawList();
    $('#fetchBtn').onclick = async (e) => {
      const btn = e.currentTarget; busy(btn, true, 'جلب…');
      $('#inbox').innerHTML = '<div class="loading">جارٍ قراءة Gmail…<div class="bar"><i></i></div></div>';
      try { const r = await api('email_fetch', { limit: 15 }, 60000); emailState.list = r.data.emails || []; emailState.sel = null; drawList(); }
      catch (x) { $('#inbox').innerHTML = '<div class="card-b"><div class="err-box">' + esc(x.message) + '</div></div>'; }
      busy(btn, false);
    };
    $('#manualBtn').onclick = () => { emailState.sel = null; fill(null); drawList(); $('#mailOut').innerHTML = ''; $('#mFrom').focus(); };
    $('#mailForm').onsubmit = async (e) => {
      e.preventDefault();
      const body = $('#mBody').value.trim(); $('#mErr').textContent = '';
      if (body.length < 10) { $('#mErr').textContent = 'الصق نص الرسالة أولاً (10 أحرف على الأقل)'; $('#mBody').focus(); return; }
      const m = emailState.sel != null ? emailState.list[emailState.sel] : {};
      const email = { from: $('#mFrom').value.trim(), subject: $('#mSubj').value.trim(), body, thread: $('#mThread').value.trim(),
        date: m.date || new Date().toISOString(), message_id: m.message_id || '', thread_id: m.thread_id || '' };
      const btn = $('#triageBtn'); busy(btn, true, 'الوكيل يحلل…');
      $('#mailOut').innerHTML = '<div class="card"><div class="loading">يصنّف الرسالة، يستخرج المهام، ويكتب المسودة…<div class="bar"><i></i></div></div></div>';
      try { const r = await api('email_triage', { email }); emailState.result = { data: r.data, email }; logAct('email', email.subject || r.data.summary, r.data.escalation && r.data.escalation.needs_human ? 'escalated' : 'done'); drawEmailResult(); }
      catch (x) { $('#mailOut').innerHTML = '<div class="err-box">' + esc(x.message) + '</div>'; }
      busy(btn, false);
    };
  }

  function drawEmailResult() {
    const { data: d, email } = emailState.result; const out = $('#mailOut');
    const c = CAT[d.category] || [d.category, 'muted'];
    const li = (arr, f) => (arr && arr.length ? '<ul class="list">' + arr.map(f).join('') + '</ul>' : '<div style="color:var(--muted);font-size:13.5px">لا يوجد</div>');
    const esc8 = d.escalation || {};
    out.innerHTML = `
    <div class="card">
      <div class="card-h">${ic('spark')}<h3>نتيجة التحليل</h3><span class="spacer"></span>
        <span class="chip ${d.confidence >= 0.8 ? 'ok' : d.confidence >= 0.7 ? 'warn' : 'bad'}">الثقة ${Math.round((d.confidence || 0) * 100)}%</span></div>
      <div class="card-b stack">
        <div class="chips"><span class="chip ${c[1]}">${esc(c[0])}</span><span class="chip">${esc(d.priority)}</span>
          <span class="chip info">${esc(REQ[d.request_type] || d.request_type)}</span><span class="chip muted">${esc(REL[d.sender.relationship] || '')} · ${esc(d.sender.email)}</span></div>
        ${esc8.needs_human ? `<div class="alert ${esc8.level === 'human_only' ? 'bad' : 'warn'}">${ic('tg')}<div><b>${esc8.level === 'human_only' ? 'يحتاج تدخلاً بشرياً — لم تُكتب مسودة' : 'تم التصعيد للمراجعة البشرية'}</b>${esc(esc8.reason)}<div style="font-size:12.5px;margin-top:4px;opacity:.85">أُرسل تنبيه إلى جروب التيليجرام.</div></div></div>` : ''}
        <div><div class="sec-t">الملخص</div><div class="summary-txt">${miss(d.summary)}</div></div>
        <div class="kv">
          <div><div class="sec-t">نقاط العمل</div>${li(d.action_items, (a) => `<li>${miss(a.task)}<small>المسؤول: ${esc(a.owner)}${a.due_date ? ' · ' + esc(a.due_date) : ''}${a.source_quote ? ' · «' + esc(a.source_quote) + '»' : ''}</small></li>`)}</div>
          <div><div class="sec-t">المواعيد والالتزامات</div>${li([].concat((d.dates || []).map((x) => ({ t: x.label, s: x.date + (x.is_explicit ? '' : ' (تقديري)') })), (d.commitments || []).map((x) => ({ t: x.what, s: x.who + (x.due_date ? ' · ' + x.due_date : '') }))), (x) => `<li>${esc(x.t)}<small>${esc(x.s)}</small></li>`)}</div>
          ${d.fraud_signals && d.fraud_signals.length ? `<div><div class="sec-t" style="color:var(--bad)">مؤشرات الاحتيال</div>${li(d.fraud_signals, (x) => '<li>' + esc(x) + '</li>')}</div>` : ''}
          <div><div class="sec-t">المخاطر</div>${li(d.risks, (x) => '<li>' + esc(x) + '</li>')}</div>
          ${d.missing_data && d.missing_data.length ? `<div><div class="sec-t miss">بيانات ناقصة [MISSING_DATA]</div>${li(d.missing_data, (x) => '<li>' + esc(x) + '</li>')}</div>` : ''}
          ${d.clarifying_questions && d.clarifying_questions.length ? `<div><div class="sec-t">أسئلة التوضيح</div>${li(d.clarifying_questions, (x) => '<li>' + esc(x) + '</li>')}</div>` : ''}
        </div>
      </div>
    </div>
    ${d.reply && d.reply.needed ? `
    <div class="card" style="margin-top:16px">
      <div class="card-h">${ic('send')}<h3>مسودة الرد</h3><span class="spacer"></span><span class="chip warn">requires_approval</span></div>
      <div class="card-b stack">
        <div class="grid g2"><div><label class="lbl" for="dTo">إلى</label><input class="field" id="dTo" value="${esc(d.reply.to)}" dir="ltr"></div>
          <div><label class="lbl" for="dSubj">الموضوع</label><input class="field" id="dSubj" value="${esc(d.reply.subject)}"></div></div>
        <div><label class="lbl" for="dBody">النص <small>— النبرة: ${esc(d.reply.tone)}</small></label>
          <textarea class="field" id="dBody" rows="10" dir="${d.language === 'en' ? 'ltr' : 'rtl'}">${esc(d.reply.body)}</textarea></div>
        <div class="alert warn" id="missWarn" hidden>${ic('alert')}<div>المسودة تحتوي <strong>[MISSING_DATA]</strong> — أكمل هذه الحقول قبل الإرسال.</div></div>
        <div class="actions">
          <button class="btn accent" id="sendBtn">${ic('send')} اعتماد وإرسال</button>
          <button class="btn" id="draftBtn">حفظ كمسودة في Gmail</button>
          <button class="btn ghost" id="copyBtn">${ic('copy')} نسخ</button>
        </div>
      </div>
    </div>` : ''}
    <details class="json" style="margin-top:16px"><summary>مخرجات JSON (عقد المخرجات)</summary><pre>${esc(JSON.stringify(d, null, 2))}</pre></details>`;
    if (!(d.reply && d.reply.needed)) return;
    const draft = () => ({ to: $('#dTo').value.trim(), subject: $('#dSubj').value.trim(), body: $('#dBody').value, message_id: email.message_id, thread_id: email.thread_id });
    const chk = () => { $('#missWarn').hidden = !/\[MISSING_DATA/.test($('#dBody').value); };
    $('#dBody').oninput = chk; chk();
    $('#copyBtn').onclick = async () => { try { await navigator.clipboard.writeText($('#dBody').value); toast('تم نسخ الرد'); } catch (e) { $('#dBody').select(); toast('حدد النص وانسخه يدوياً'); } };
    $('#draftBtn').onclick = async (e) => {
      const btn = e.currentTarget; busy(btn, true, 'حفظ…');
      try { const r = await api('email_draft', { draft: draft() }, 60000); toast(r.data.demo ? 'وضع تجريبي: لم تُحفظ مسودة فعلية' : 'حُفظت المسودة في Gmail ✓'); }
      catch (x) { toast(x.message, 4200); }
      busy(btn, false);
    };
    $('#sendBtn').onclick = () => {
      const dr = draft();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dr.to)) return toast('بريد المستلم غير صالح');
      if (/\[MISSING_DATA/.test(dr.body)) { $('#missWarn').hidden = false; $('#dBody').focus(); return toast('أكمل الحقول الناقصة أولاً'); }
      confirmSend(dr);
    };
  }

  function confirmSend(dr) {
    layer.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="cT">
      <div class="card">
        <div class="card-h">${ic('shield')}<h3 id="cT">اعتماد الإرسال</h3></div>
        <div class="card-b stack">
          <div class="list"><li><small>إلى</small><span dir="ltr">${esc(dr.to)}</span></li><li><small>الموضوع</small>${esc(dr.subject)}</li></div>
          <label style="display:flex;gap:10px;align-items:center;font-size:14px"><input type="checkbox" id="cOk" style="width:18px;height:18px"> راجعت المسودة وأعتمد إرسالها باسم الشركة</label>
          <div class="actions"><button class="btn accent" id="cSend" disabled>${ic('send')} إرسال الآن</button><button class="btn" data-close>إلغاء</button></div>
        </div>
      </div>
    </div>`;
    const close = () => { layer.innerHTML = ''; };
    $$('[data-close]', layer).forEach((b) => (b.onclick = close));
    $('#cOk').onchange = (e) => { $('#cSend').disabled = !e.target.checked; };
    $('#cSend').onclick = async (e) => {
      const btn = e.currentTarget; busy(btn, true, 'إرسال…');
      try { const r = await api('email_send', { draft: dr, approved: true }, 60000); close(); logAct('email', 'رد إلى ' + dr.to, 'sent'); toast(r.data.demo ? 'وضع تجريبي: لم يُرسل شيء فعلياً' : 'تم الإرسال ✓ وسُجّل في التيليجرام'); }
      catch (x) { busy(btn, false); toast(x.message, 4500); }
    };
  }

  // ---------- file reading (csv/txt/json/xlsx) ----------
  async function readFileAsText(file) {
    if (file.size > 8 * 1024 * 1024) throw new Error('الملف أكبر من 8MB');
    if (/\.(xlsx|xlsm)$/i.test(file.name)) {
      const ExcelJS = await ensureExcel();
      const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await file.arrayBuffer());
      const out = [];
      wb.eachSheet((ws) => {
        out.push('### ' + ws.name);
        let n = 0;
        ws.eachRow({ includeEmpty: false }, (row) => {
          if (n++ > 1500) return;
          const vals = row.values.slice(1).map((v) => {
            if (v == null) return '';
            if (v instanceof Date) return v.toISOString().slice(0, 10);
            if (typeof v === 'object') return v.result != null ? v.result : v.text || (v.richText ? v.richText.map((t) => t.text).join('') : '');
            return v;
          });
          out.push(vals.map((x) => (/[",\n]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : x)).join(','));
        });
      });
      return out.join('\n');
    }
    return await file.text();
  }
  function wireFile(input, target, label) {
    input.onchange = async () => {
      const f = input.files[0]; if (!f) return;
      label.textContent = 'جارٍ القراءة…';
      try { const t = await readFileAsText(f); target.value = t.slice(0, 60000); label.textContent = f.name + ' — ' + t.split('\n').length + ' سطر'; }
      catch (x) { label.textContent = x.message; }
      input.value = '';
    };
  }

  // ---------- REPORT ----------
  const PERIODS = [['daily', 'يومي'], ['weekly', 'أسبوعي'], ['monthly', 'شهري'], ['quarterly', 'ربع سنوي'], ['annual', 'سنوي']];
  let lastReport = null;
  function pageReport(el) {
    el.innerHTML = `
    <div class="ws report">
      <form class="card" id="repForm">
        <div class="card-h">${ic('report')}<h3>مدخلات التقرير</h3></div>
        <div class="card-b stack">
          <div><span class="lbl">نوع الفترة</span><div class="seg" id="period">${PERIODS.map(([k, v]) => `<button type="button" data-v="${k}" aria-pressed="${k === 'monthly'}">${v}</button>`).join('')}</div></div>
          <div class="grid g2">
            <div><label class="lbl" for="rLabel">تسمية الفترة</label><input class="field" id="rLabel" placeholder="نوفمبر 2026"></div>
            <div><label class="lbl" for="rCo">اسم الشركة</label><input class="field" id="rCo" value="${esc(session().company || '')}"></div>
          </div>
          <div><label class="lbl" for="rAud">الجمهور المستهدف</label><input class="field" id="rAud" placeholder="الإدارة التنفيذية ومجلس الإدارة"></div>
          <div class="grid g2">
            <div><label class="lbl" for="rCls">التصنيف</label><select class="field" id="rCls"><option value="confidential">سري</option><option value="internal" selected>داخلي</option><option value="public">عام</option></select></div>
            <div><label class="lbl" for="rLang">اللغة</label><select class="field" id="rLang"><option value="ar">العربية</option><option value="en">English</option></select></div>
          </div>
          <div><label class="lbl" for="rData">البيانات الخام <small>CSV أو JSON أو نص أو جدول ملصوق</small></label>
            <textarea class="field mono" id="rData" rows="8" placeholder="الفرع,الإيراد,المستهدف,الطلبات&#10;الشمالي,522300,450000,3400"></textarea>
            <label class="file" style="margin-top:8px"><input type="file" id="rFile" accept=".csv,.txt,.json,.xlsx,.xlsm"><span class="btn sm">${ic('download')} رفع ملف</span><span id="rFileL">CSV · JSON · TXT · XLSX</span></label></div>
          <div><label class="lbl" for="rTargets">المستهدفات <small>(اختياري)</small></label><textarea class="field" id="rTargets" rows="3" placeholder="الإيرادات الشهرية: 1,200,000 ر.س&#10;نسبة المرتجعات: ≤ 2.5%"></textarea></div>
          <div><label class="lbl" for="rNotes">ملاحظات وسياق <small>(اختياري)</small></label><textarea class="field" id="rNotes" rows="3" placeholder="أحداث مؤثرة، حملات، أعطال…"></textarea></div>
          <div class="form-err" id="rErr" role="alert" style="margin:0;min-height:0"></div>
          <button class="btn primary block" id="repBtn" type="submit">${ic('spark')} بناء التقرير</button>
        </div>
      </form>
      <div id="repOut">${lastReport ? '' : `<div class="card"><div class="empty"><div class="em-ic">${ic('report')}</div><h4>لا يوجد تقرير بعد</h4><div>أدخل البيانات واضغط «بناء التقرير». الحقول الناقصة تظهر بعلامة <span class="miss">[MISSING_DATA]</span> ولا تُختلق.</div></div></div>`}</div>
    </div>`;
    let period = 'monthly';
    $$('#period button').forEach((b) => (b.onclick = () => { period = b.dataset.v; $$('#period button').forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
    wireFile($('#rFile'), $('#rData'), $('#rFileL'));
    if (lastReport) drawReport(lastReport);
    $('#repForm').onsubmit = async (e) => {
      e.preventDefault(); $('#rErr').textContent = '';
      const data = $('#rData').value.trim();
      if (data.length < 10 && !isDemo()) { $('#rErr').textContent = 'أضف بيانات التقرير (لصقاً أو برفع ملف)'; $('#rData').focus(); return; }
      const input = { period_type: period, period_label: $('#rLabel').value.trim(), company: $('#rCo').value.trim(), audience: $('#rAud').value.trim(),
        classification: $('#rCls').value, language: $('#rLang').value, data, targets: $('#rTargets').value.trim(), notes: $('#rNotes').value.trim(), template: 'executive-corporate' };
      const btn = $('#repBtn'); busy(btn, true, 'الوكيل يبني التقرير…');
      $('#repOut').innerHTML = '<div class="card"><div class="loading">يحلل البيانات، يحسب الانحرافات، ويكتب الملخص التنفيذي… قد يستغرق دقيقة.<div class="bar"><i></i></div></div></div>';
      try { const r = await api('report', { input }); lastReport = r.data; logAct('report', r.data.report_meta.title + ' — ' + r.data.report_meta.period_label, 'approval'); drawReport(r.data); }
      catch (x) { $('#repOut').innerHTML = '<div class="err-box">' + esc(x.message) + '</div>'; }
      busy(btn, false);
    };
  }

  function reportHTML(d) {
    const m = d.report_meta; const sp = d.export_spec || {};
    const PER = Object.fromEntries(PERIODS); const ST = { on_track: 'على المسار', at_risk: 'تحت المراقبة', off_track: 'خارج المسار', no_data: 'لا بيانات' };
    const CLS = { confidential: 'سري', internal: 'داخلي', public: 'عام' }; const LV = { low: 'منخفض', medium: 'متوسط', high: 'مرتفع' };
    const today = new Date().toLocaleDateString('ar-SA-u-ca-gregory', { year: 'numeric', month: 'long', day: 'numeric' });
    const tbl = (cols, rows, numIdx) => `<table><thead><tr>${cols.map((c) => '<th>' + esc(c) + '</th>').join('')}</tr></thead><tbody>${rows.map((r) => '<tr>' + r.map((c, i) => `<td${numIdx && numIdx.includes(i) ? ' class="num"' : ''}>${c}</td>`).join('') + '</tr>').join('')}</tbody></table>`;
    let n = 0; const H = (t) => `<h2>${++n}. ${esc(t)}</h2>`;
    return `
    <div class="d-head">
      <div><div class="d-org">${esc(m.prepared_for)}</div><h1>${esc(m.title)}</h1><p class="d-sub">${esc(m.subtitle)}</p></div>
      <div class="d-meta"><span class="cls ${esc(m.classification)}">${CLS[m.classification] || ''}</span><br>تقرير ${PER[m.period_type] || ''}<br><b>${esc(m.period_label)}</b><br>${esc(today)}<br>الجمهور: ${esc(m.audience)}</div>
    </div>
    ${H('الملخص التنفيذي')}
    <div class="exec"><p class="headline">${miss(d.executive_summary.headline)}</p>
      ${d.executive_summary.paragraphs.map((p) => '<p style="margin:0 0 8px">' + miss(p) + '</p>').join('')}
      <ul class="km">${d.executive_summary.key_messages.map((k) => '<li>' + miss(k) + '</li>').join('')}</ul></div>
    ${d.kpis.length ? H('مؤشرات الأداء الرئيسية') + `<div class="kpis">${d.kpis.map((k) => `<div class="kpi ${k.status}"><div class="n">${esc(k.name)}</div><div class="v">${fmtVal(k.actual, k.unit)}</div>
        <div class="t"><span>المستهدف: ${typeof k.target === 'number' ? fmtNum(k.target) : '—'}</span><span class="st ${k.status}">${ST[k.status]}</span></div></div>`).join('')}</div>` +
      tbl(['المؤشر', 'الفعلي', 'المستهدف', 'السابق', 'الانحراف', 'الحالة', 'تعليق'],
        d.kpis.map((k) => [esc(k.name), fmtVal(k.actual, k.unit), typeof k.target === 'number' ? fmtNum(k.target) : '<span class="m">[MISSING_DATA]</span>', typeof k.previous === 'number' ? fmtNum(k.previous) : '—', pct(k.variance_pct), `<span class="st ${k.status}">${ST[k.status]}</span>`, miss(k.comment)]), [1, 2, 3, 4]) : ''}
    ${d.sections.map((s) => H(s.heading) + s.body.map((p) => '<p>' + miss(p) + '</p>').join('') + (s.table ? tbl(s.table.columns, s.table.rows.map((r) => r.map(miss)), s.table.columns.map((c, i) => (i > 0 ? i : -1))) : '') + (s.callout ? '<div class="callout">' + miss(s.callout) + '</div>' : '')).join('')}
    ${d.variances.length ? H('تحليل الانحرافات') + tbl(['البند', 'المتوقع', 'الفعلي', 'الأثر', 'السبب'], d.variances.map((v) => [esc(v.item), miss(v.expected), miss(v.actual), miss(v.impact), miss(v.cause)])) : ''}
    ${d.risks.length ? H('المخاطر') + tbl(['الخطر', 'الاحتمال', 'الأثر', 'الإجراء الوقائي', 'المالك'], d.risks.map((r) => [miss(r.risk), `<span class="lvl ${r.likelihood}">${LV[r.likelihood]}</span>`, `<span class="lvl ${r.impact}">${LV[r.impact]}</span>`, miss(r.mitigation), esc(r.owner)])) : ''}
    ${d.recommendations.length ? H('التوصيات') + tbl(['#', 'الإجراء', 'المبرر', 'المالك', 'الموعد', 'الأولوية'], d.recommendations.map((r, i) => [i + 1, miss(r.action), miss(r.rationale), esc(r.owner), miss(r.due), `<span class="lvl ${r.priority}">${LV[r.priority]}</span>`])) : ''}
    ${H('ملحق منهجي')}
    <div class="appx">
      <h3>مصادر البيانات</h3><ul>${d.methodology.data_sources.map((x) => '<li>' + miss(x) + '</li>').join('')}</ul>
      <h3>طريقة الحساب</h3><ul>${d.methodology.calculations.map((x) => '<li>' + miss(x) + '</li>').join('')}</ul>
      ${d.methodology.assumptions.length ? '<h3>الافتراضات</h3><ul>' + d.methodology.assumptions.map((x) => '<li>' + miss(x) + '</li>').join('') + '</ul>' : ''}
      ${d.methodology.limitations.length ? '<h3>القيود</h3><ul>' + d.methodology.limitations.map((x) => '<li>' + miss(x) + '</li>').join('') + '</ul>' : ''}
      ${d.missing_data.length ? '<h3>بيانات ناقصة</h3>' + tbl(['الحقل', 'سبب الحاجة', 'الأثر'], d.missing_data.map((x) => [esc(x.field), esc(x.why_needed), esc(x.impact)])) : ''}
      <p style="margin-top:12px">مؤشر جودة البيانات: <b>${fmtNum(d.data_quality_score, 0)}/100</b> · حالة الوثيقة: <b>مسودة بانتظار الاعتماد</b></p>
    </div>
    <div class="d-foot"><span>${esc(sp.header_text || '')}</span><span>${esc(sp.footer_text || '')}</span></div>`;
  }

  function drawReport(d) {
    const out = $('#repOut'); if (!out) return;
    const checks = d.system_checks || [];
    out.innerHTML = `
    <div class="doc-toolbar"><div class="card" style="padding:12px 14px"><div class="actions">
      <button class="btn primary sm" id="pdfBtn">${ic('print')} طباعة / PDF</button>
      <button class="btn sm" id="docBtn">${ic('download')} Word</button>
      <button class="btn sm" id="jsonBtn">${ic('copy')} JSON</button>
      <span class="spacer"></span>
      <span class="chip ${d.data_quality_score >= 80 ? 'ok' : d.data_quality_score >= 60 ? 'warn' : 'bad'}">جودة البيانات ${fmtNum(d.data_quality_score, 0)}/100</span>
      <span class="chip warn">بانتظار الاعتماد</span>
    </div>
    ${d.missing_data.length ? `<div class="alert warn" style="margin-top:10px">${ic('alert')}<div><b>بيانات ناقصة (${d.missing_data.length})</b>${d.missing_data.map((x) => esc(x.field)).join(' · ')}</div></div>` : ''}
    ${checks.length ? `<div class="alert ok" style="margin-top:10px">${ic('shield')}<div><b>تصحيحات النظام الآلية</b>${checks.map(esc).join(' · ')}</div></div>` : ''}
    </div></div>
    <article class="doc" id="reportDoc" dir="${d.report_meta.language === 'en' ? 'ltr' : 'rtl'}" lang="${d.report_meta.language}">${reportHTML(d)}</article>`;
    $('#pdfBtn').onclick = () => { document.title = d.report_meta.title + ' — ' + d.report_meta.period_label; window.print(); };
    $('#jsonBtn').onclick = () => download('report.json', new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
    $('#docBtn').onclick = () => {
      const css = Array.from(document.styleSheets).flatMap((s) => { try { return Array.from(s.cssRules).map((r) => r.cssText); } catch (e) { return []; } })
        .filter((t) => t.startsWith('.doc')).join('\n').replace(/\.doc /g, '');
      const dir = d.report_meta.language === 'en' ? 'ltr' : 'rtl';
      const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${esc(d.report_meta.title)}</title>
        <!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
        <style>@page Section1{size:21cm 29.7cm;margin:2cm 1.8cm;mso-header-margin:1cm;mso-footer-margin:1cm}div.Section1{page:Section1}
        body{font-family:"IBM Plex Sans Arabic",Tahoma,Arial,sans-serif;font-size:11pt;color:#1B2330;direction:${dir}}
        ${css} .kpis{display:none} th{background:#29467A;color:#fff} td,th{border:1px solid #D9DEE5;padding:6px 8px}</style></head>
        <body dir="${dir}"><div class="Section1">${reportHTML(d)}</div></body></html>`;
      download((d.report_meta.title || 'report').replace(/[\\/:*?"<>|]/g, ' ') + '.doc', new Blob(['\ufeff', html], { type: 'application/msword' }));
    };
  }

  // ---------- SHEET ----------
  let lastSheet = null;
  const KINDS = [['auto', 'اكتشاف تلقائي'], ['invoices', 'فواتير'], ['sales', 'مبيعات'], ['inventory', 'مخزون'], ['tasks', 'متابعة مهام'], ['tracking', 'تتبع'], ['hr', 'موارد بشرية'], ['finance', 'مالية'], ['crm', 'عملاء CRM']];
  function pageSheet(el) {
    el.innerHTML = `
    <div class="ws">
      <form class="card" id="shForm">
        <div class="card-h">${ic('sheet')}<h3>مواصفات الملف</h3></div>
        <div class="card-b stack">
          <div class="grid g2">
            <div><label class="lbl" for="sKind">نوع المدخل</label><select class="field" id="sKind">${KINDS.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
            <div><label class="lbl" for="sTarget">المنصة</label><select class="field" id="sTarget"><option value="both">Excel + Google Sheets</option><option value="excel">Excel 365</option><option value="google_sheets">Google Sheets</option></select></div>
          </div>
          <div class="grid g3">
            <div><label class="lbl" for="sLang">اللغة</label><select class="field" id="sLang"><option value="ar">العربية</option><option value="en">English</option></select></div>
            <div><label class="lbl" for="sCur">العملة</label><input class="field" id="sCur" value="ر.س"></div>
            <div><label class="lbl" for="sRows">صفوف مجهزة</label><input class="field" id="sRows" type="number" min="20" max="2000" value="200"></div>
          </div>
          <div><label class="lbl" for="sDesc">ماذا تريد أن يفعل الملف؟</label><textarea class="field" id="sDesc" rows="5" placeholder="مثال: نظام فواتير يحسب الضريبة 15% والإجمالي وتاريخ الاستحقاق، ويلوّن المتأخرة بالأحمر، مع لوحة ملخص للتحصيل."></textarea></div>
          <div><label class="lbl" for="sSample">عينة بيانات <small>(اختياري — لا يخترع الوكيل بيانات)</small></label>
            <textarea class="field mono" id="sSample" rows="5" placeholder="رقم الفاتورة,التاريخ,العميل,المبلغ&#10;INV-1001,2026-10-05,C-01,12500"></textarea>
            <label class="file" style="margin-top:8px"><input type="file" id="sFile" accept=".csv,.txt,.json,.xlsx,.xlsm"><span class="btn sm">${ic('download')} رفع ملف</span><span id="sFileL">CSV · XLSX</span></label></div>
          <div class="form-err" id="sErr" role="alert" style="margin:0;min-height:0"></div>
          <button class="btn primary block" id="shBtn" type="submit" >${ic('spark')} تصميم الملف</button>
        </div>
      </form>
      <div id="shOut">${lastSheet ? '' : `<div class="card"><div class="empty"><div class="em-ic">${ic('sheet')}</div><h4>لا يوجد ملف بعد</h4><div>صف احتياجك وسيختار الوكيل الأوراق والأعمدة والدوال والألوان، ثم تحمّل ملف .xlsx جاهزاً.</div></div></div>`}</div>
    </div>`;
    wireFile($('#sFile'), $('#sSample'), $('#sFileL'));
    if (lastSheet) drawSheet(lastSheet);
    $('#shForm').onsubmit = async (e) => {
      e.preventDefault(); $('#sErr').textContent = '';
      const desc = $('#sDesc').value.trim();
      if (desc.length < 10 && !isDemo()) { $('#sErr').textContent = 'اكتب وصفاً لما تريده من الملف (10 أحرف على الأقل)'; $('#sDesc').focus(); return; }
      const input = { kind: $('#sKind').value, target: $('#sTarget').value, language: $('#sLang').value, currency: $('#sCur').value.trim(), rows: +$('#sRows').value || 200, description: desc, sample: $('#sSample').value.trim() };
      const btn = $('#shBtn'); busy(btn, true, 'الوكيل يصمم…');
      $('#shOut').innerHTML = '<div class="card"><div class="loading">يحلل نوع المدخل، يختار الدوال، يبني الأوراق، ويفحص الصيغ…<div class="bar" style="--brand:var(--c-sheet)"><i></i></div></div></div>';
      try { const r = await api('sheet', { input }); lastSheet = r.data; logAct('sheet', r.data.workbook.title, 'done'); drawSheet(r.data); }
      catch (x) { $('#shOut').innerHTML = '<div class="err-box">' + esc(x.message) + '</div>'; }
      busy(btn, false);
    };
  }

  function drawSheet(d) {
    const out = $('#shOut'); if (!out) return;
    const P = d.palette; const qc = d.quality_checks || [];
    const errs = qc.filter((q) => q.level === 'error').length;
    const sw = (k, label) => `<span class="sw"><i style="background:${esc(P[k])}"></i>${label}<code style="font-size:11px;color:var(--muted)">${esc(P[k])}</code></span>`;
    const TYPES = { text: 'نص', number: 'رقم', currency: 'مبلغ', percent: 'نسبة', date: 'تاريخ', boolean: 'نعم/لا', id: 'معرّف', email: 'بريد', phone: 'جوال', formula: 'صيغة' };
    out.innerHTML = `
    <div class="stack">
      <div class="card"><div class="card-b stack">
        <div class="sheet-head">
          <div style="flex:1;min-width:220px"><div class="sec-t">${esc(({ invoices: 'فواتير', sales: 'مبيعات', inventory: 'مخزون', tasks: 'مهام', tracking: 'تتبع', hr: 'موارد بشرية', finance: 'مالية', crm: 'CRM', other: 'أخرى' })[d.input_profile.detected_type] || '')} · ${d.sheets.length} أوراق</div>
            <h3>${esc(d.workbook.title)}</h3><div style="color:var(--muted);font-size:14px">${esc(d.workbook.purpose)}</div></div>
          <button class="btn primary" id="xlsxBtn">${ic('download')} تحميل Excel ‎.xlsx</button>
        </div>
        <div class="chips"><span class="chip ${errs ? 'bad' : 'ok'}">فحص الصيغ: ${errs ? errs + ' أخطاء' : 'سليم ✓'}</span>
          <span class="chip info">${esc(({ both: 'Excel + Google Sheets', excel: 'Excel 365', google_sheets: 'Google Sheets' })[d.workbook.target])}</span>
          <span class="chip">${d.function_dictionary.length} دالة</span><span class="chip warn">requires_approval</span></div>
        ${qc.length ? `<details><summary style="cursor:pointer;font-size:13.5px;font-weight:600">ملاحظات الفاحص (${qc.length})</summary>${qc.map((q) => `<div class="qc"><span class="chip ${q.level === 'error' ? 'bad' : 'warn'}" style="height:22px">${q.level === 'error' ? 'خطأ' : 'تنبيه'}</span><span><code>${esc(q.where)}</code> ${esc(q.message)}</span></div>`).join('')}</details>` : ''}
        ${d.missing_data.length ? `<div class="alert warn">${ic('alert')}<div><b>بيانات ناقصة</b>${d.missing_data.map(miss).join(' · ')}</div></div>` : ''}
      </div></div>

      <div class="card"><div class="card-h"><h3>الأوراق والأعمدة</h3></div><div class="card-b">
        <div class="tabs" role="tablist">${d.sheets.map((s, i) => `<button role="tab" aria-selected="${i === 0}" data-i="${i}">${esc(s.name)}</button>`).join('')}</div>
        <div id="shTab"></div></div></div>

      <div class="card"><div class="card-h"><h3>نظام الألوان والتنسيق</h3></div><div class="card-b stack">
        <div class="swatches">${sw('primary', 'أساسي')}${sw('secondary', 'ثانوي')}${sw('band_fill', 'صفوف متبادلة')}${sw('success', 'نجاح')}${sw('warning', 'تحذير')}${sw('danger', 'خطر')}</div>
        <div style="font-size:14px;color:var(--ink-2)">${esc(P.rationale)}</div></div></div>

      <div class="card"><div class="card-h"><h3>قاموس الدوال</h3></div><div class="card-b"><div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>الدالة</th><th>أين</th><th>لماذا</th><th>البديل</th></tr></thead>
        <tbody>${d.function_dictionary.map((f) => `<tr><td><code>${esc(f.function)}</code></td><td>${esc(f.used_in)}</td><td>${esc(f.why)}</td><td>${esc(f.fallback)}</td></tr>`).join('')}</tbody></table></div></div></div>

      <div class="kv">
        <div class="card"><div class="card-h"><h3>اختبارات التحقق</h3></div><div class="card-b"><ul class="list">${d.validation_tests.map((t) => `<li><b>${esc(t.test)}</b><small>${esc(t.how)} ← ${esc(t.expected)}</small></li>`).join('')}</ul></div></div>
        <div class="card"><div class="card-h"><h3>خطوات الإدخال الآمن</h3></div><div class="card-b"><ol style="margin:0;padding-inline-start:20px;display:grid;gap:6px;font-size:14px">${d.entry_steps.map((s) => '<li>' + esc(s) + '</li>').join('')}</ol></div></div>
      </div>
      <details class="json"><summary>مخرجات JSON (عقد المخرجات)</summary><pre>${esc(JSON.stringify(d, null, 2))}</pre></details>
    </div>`;
    const showTab = (i) => {
      const s = d.sheets[i];
      $$('.tabs button', out).forEach((b) => b.setAttribute('aria-selected', +b.dataset.i === i));
      let html = `<p style="margin:0 0 10px;color:var(--muted);font-size:13.5px">${esc(s.description)} · تجميد ${s.freeze_rows} صف${s.autofilter ? ' · تصفية' : ''}${s.rows_to_prepare ? ' · ' + s.rows_to_prepare + ' صف مجهز' : ''}</p>`;
      if (s.columns.length) {
        html += `<div class="tbl-wrap"><table class="tbl sheet-prev"><thead><tr>${s.columns.map((c) => `<th style="background:${esc(P.primary)}">${esc(c.letter)} · ${esc(c.header)}</th>`).join('')}</tr></thead><tbody>
          <tr>${s.columns.map((c) => `<td><span class="chip muted" style="height:22px">${TYPES[c.type] || c.type}</span>${c.validation.type !== 'none' ? ' <span class="chip info" style="height:22px">تحقق</span>' : ''}</td>`).join('')}</tr>
          <tr>${s.columns.map((c) => `<td>${c.formula ? '<code>' + esc(c.formula.replace(/\{r\}/g, '2')) + '</code>' : '<span style="color:var(--muted);font-size:12px">' + esc(c.number_format) + '</span>'}</td>`).join('')}</tr>
          ${s.sample_rows.slice(0, 5).map((r) => '<tr>' + r.map((v, j) => `<td>${s.columns[j] && s.columns[j].formula ? '<span style="color:var(--muted)">ƒ</span>' : esc(v)}</td>`).join('') + '</tr>').join('')}
        </tbody></table></div>`;
      }
      if (s.summary_cells.length) html += `<div class="tbl-wrap" style="margin-top:12px"><table class="tbl"><thead><tr><th>الخلية</th><th>البند</th><th>الصيغة</th></tr></thead><tbody>${s.summary_cells.map((c) => `<tr><td>${esc(c.cell)}</td><td>${esc(c.label)}</td><td><code>${esc(c.formula)}</code></td></tr>`).join('')}</tbody></table></div>`;
      if (s.conditional_formats.length) html += `<div class="sec-t" style="margin-top:14px">التنسيق الشرطي</div><ul class="list">${s.conditional_formats.map((c) => `<li><span class="chip ${c.style === 'danger' ? 'bad' : c.style === 'success' ? 'ok' : c.style === 'warning' ? 'warn' : 'info'}" style="height:22px">${esc(c.style)}</span> <code>${esc(c.range)}</code> ${c.rule === 'expression' ? '<code>' + esc(c.formula) + '</code>' : esc(c.rule) + ' ' + esc(c.value)}</li>`).join('')}</ul>`;
      $('#shTab').innerHTML = html;
    };
    $$('.tabs button', out).forEach((b) => (b.onclick = () => showTab(+b.dataset.i)));
    showTab(0);
    $('#xlsxBtn').onclick = async (e) => {
      const btn = e.currentTarget; busy(btn, true, 'جارٍ بناء الملف…');
      try {
        const ExcelJS = await ensureExcel();
        const wb = await window.XlsxBuilder.build(ExcelJS, d);
        const buf = await wb.xlsx.writeBuffer();
        download((d.workbook.title || 'workbook').replace(/[\\/:*?"<>|]/g, ' ') + '.xlsx', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        toast('تم تحميل الملف ✓');
      } catch (x) { toast(x.message || 'تعذّر بناء الملف', 4200); }
      busy(btn, false);
    };
  }

  // ---------- boot ----------
  if (!location.hash) location.hash = session() ? '#/hub' : '#/login';
  route();
})();
