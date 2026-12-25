/* Rawahil core — storage, i18n, server API client (/api/*), UI helpers. No keys live in the browser. */
(function () {
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} }
  };
  const cfg = () => Object.assign({ lang: "ar" }, LS.get("rw_cfg", {}));
  const saveCfg = (c) => LS.set("rw_cfg", Object.assign(cfg(), c));

  const T = {
    ar: { appName: "رواحل", tagline: "برج التحكم اللوجستي", fleet: "الشاحنات", team: "الفريق", register: "تسجيل شاحنة", dashboard: "لوحة التحكم",
      search: "ابحث عن شاحنة، رافعة، لوحة أو VIN…", moving: "في الطريق", stopped: "متوقفة", loading: "تحميل / تفريغ", delayed: "متأخرة", atDock: "على الرصيف", delivered: "تم التسليم",
      cleared: "مُخلّصة", pending: "قيد التخليص", held: "محجوزة جمركياً", reefer: "مبردة", carrier: "ناقلة سيارات", customs: "ترانزيت", general: "بضائع عامة",
      track: "تتبع", action: "تنبيه", ask: "اسأل المساعد", locate: "تحديد في الموقع", copied: "تم النسخ", saved: "تم الحفظ",
      synced: "وصلت إلى n8n", offline: "حُفظت مؤقتاً — ستُرسل تلقائياً عند عودة الاتصال", cancel: "إلغاء", confirm: "موافقة وإرسال", save: "حفظ" },
    en: { appName: "Rawahil", tagline: "Logistics Control Tower", fleet: "Trucks", team: "Team", register: "Register truck", dashboard: "Dashboard",
      search: "Search trucks, forklifts, plates or VIN…", moving: "In transit", stopped: "Stopped", loading: "Loading", delayed: "Delayed", atDock: "At dock", delivered: "Delivered",
      cleared: "Cleared", pending: "Clearing", held: "Customs hold", reefer: "Reefer", carrier: "Car carrier", customs: "Transit", general: "General cargo",
      track: "Track", action: "Alert", ask: "Ask AI", locate: "Locate on site", copied: "Copied", saved: "Saved",
      synced: "Delivered to n8n", offline: "Queued — will send automatically when back online", cancel: "Cancel", confirm: "Approve & send", save: "Save" }
  };
  const lang = () => cfg().lang;
  const t = (k) => (T[lang()] && T[lang()][k]) || T.ar[k] || k;
  function applyLang() {
    const l = lang(); document.documentElement.lang = l; document.documentElement.dir = l === "ar" ? "rtl" : "ltr";
    document.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
    document.querySelectorAll("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
    document.querySelectorAll("[data-ar]").forEach((el) => (el.textContent = l === "ar" ? el.dataset.ar : el.dataset.en));
  }
  function toggleLang() { saveCfg({ lang: lang() === "ar" ? "en" : "ar" }); applyLang(); document.dispatchEvent(new Event("rw:lang")); }

  const CITIES = {
    JED: { ar: "ميناء جدة الإسلامي", en: "Jeddah Islamic Port", short: ["جدة", "Jeddah"], lat: 21.4858, lng: 39.1925 },
    RUH: { ar: "ميناء الرياض الجاف", en: "Riyadh Dry Port", short: ["الرياض", "Riyadh"], lat: 24.6748, lng: 46.7880 },
    DMM: { ar: "ميناء الملك عبدالعزيز بالدمام", en: "King Abdulaziz Port, Dammam", short: ["الدمام", "Dammam"], lat: 26.4880, lng: 50.1990 },
    BTH: { ar: "منفذ البطحاء", en: "Al Batha border crossing", short: ["البطحاء", "Al Batha"], lat: 24.0510, lng: 51.5480 },
    HAD: { ar: "منفذ الحديثة", en: "Al Haditha border crossing", short: ["الحديثة", "Al Haditha"], lat: 31.4740, lng: 37.1500 },
    QSM: { ar: "بريدة، القصيم", en: "Buraydah, Qassim", short: ["بريدة", "Buraydah"], lat: 26.3592, lng: 43.9818 },
    MKH: { ar: "مكة المكرمة", en: "Makkah", short: ["مكة", "Makkah"], lat: 21.3891, lng: 39.8579 },
    TBK: { ar: "تبوك", en: "Tabuk", short: ["تبوك", "Tabuk"], lat: 28.3838, lng: 36.5550 },
    KHB: { ar: "الخبر", en: "Khobar", short: ["الخبر", "Khobar"], lat: 26.2172, lng: 50.1971 }
  };
  const now = Date.now(), m = 60000;
  const SEED = [
    { ticket: "TRK-2300", name: "Volvo FH 460", carrier: "نقليات الجزيرة", type: "general", vin: "YV2RT40A8KB123451", plate: "أ ب د 4821", driver: "سعد العتيبي", from: "JED", to: "RUH", customs: "cleared", status: "loading", progress: 0, speed: 3, fuel: 62, signal: 4, slot: "dock-1", pallets: [6, 24], shipment: "SHP-78640" },
    { ticket: "TRK-2317", name: "Mercedes Actros 1845", carrier: "الخطوط الذهبية", type: "customs", vin: "WDB9634031L987654", plate: "ح ط ر 7310", driver: "فهد الشمري", from: "BTH", to: "RUH", customs: "held", status: "delayed", progress: .18, speed: 0, fuel: 51, signal: 3, slot: "gate", pallets: [0, 22], shipment: "SHP-78655" },
    { ticket: "TRK-2289", name: "Scania R500", carrier: "ساحل للنقل", type: "carrier", vin: "XLER4X20005123987", plate: "س ع ن 1188", driver: "ماجد الحربي", from: "DMM", to: "RUH", customs: "cleared", status: "moving", progress: .71, speed: 84, fuel: 39, signal: 4, slot: "road", pallets: [18, 18], shipment: "SHP-78602" },
    { ticket: "TRK-2324", name: "MAN TGX 18.510", carrier: "تبريد الشرق", type: "reefer", vin: "WMA06XZZ4LM456123", plate: "ق ل ه 5032", driver: "عبدالله القحطاني", from: "RUH", to: "QSM", customs: "cleared", status: "atDock", progress: 0, speed: 0, fuel: 95, signal: 4, temp: 2.1, slot: "dock-3", pallets: [14, 20], shipment: "SHP-78671" },
    { ticket: "TRK-2296", name: "DAF XF 480", carrier: "الخطوط الذهبية", type: "customs", vin: "XLRTEH4300G765432", plate: "ك م ي 9014", driver: "نايف الدوسري", from: "HAD", to: "TBK", customs: "pending", status: "stopped", progress: .33, speed: 0, fuel: 44, signal: 2, slot: "map", pallets: [20, 20], shipment: "SHP-78611" },
    { ticket: "TRK-2271", name: "Isuzu Giga", carrier: "نقليات الجزيرة", type: "general", vin: "JALCYW16D87012345", plate: "ر س و 3307", driver: "تركي المطيري", from: "RUH", to: "MKH", customs: "cleared", status: "moving", progress: .42, speed: 96, fuel: 58, signal: 3, slot: "road", pallets: [12, 12], shipment: "SHP-78588" },
    { ticket: "TRK-2309", name: "Hino 700 Reefer", carrier: "تبريد الشرق", type: "reefer", vin: "JHHUCS2H30K004512", plate: "ط ي ب 6620", driver: "خالد الزهراني", from: "DMM", to: "KHB", customs: "cleared", status: "moving", progress: .64, speed: 78, fuel: 81, signal: 4, temp: 4.4, slot: "map", pallets: [16, 16], shipment: "SHP-78630" }
  ].map((v, i) => Object.assign(v, {
    createdAt: now - (i + 2) * 3600000, lastPing: now - (5 + i * 7) * 1000,
    history: Array.from({ length: 14 }, (_, k) => Math.max(0, Math.round((v.speed || 20) + Math.sin(k + i) * 12 - (k % 5 === 0 ? 25 : 0)))),
    stops: v.status === "delayed"
      ? [{ ar: "منفذ البطحاء — فحص جمركي", en: "Al Batha — customs inspection", min: 142, at: now - 150 * m, kind: "customs" }, { ar: "محطة وقود الهفوف", en: "Hofuf fuel stop", min: 18, at: now - 320 * m, kind: "fuel" }]
      : [{ ar: "استراحة على الطريق", en: "Rest area", min: 21 + i * 4, at: now - (95 + i * 22) * m, kind: "rest" }, { ar: "نقطة تفتيش", en: "Checkpoint", min: 5 + i, at: now - (210 + i * 14) * m, kind: "check" }]
  }));
  const STORE_KEY = "rw_vehicles_v2";
  const Store = {
    all() { let v = LS.get(STORE_KEY, null); if (!v || !v.length) { v = SEED; LS.set(STORE_KEY, v); } return v; },
    save(list) { LS.set(STORE_KEY, list); },
    add(v) { const l = Store.all(); l.unshift(v); Store.save(l); return v; },
    find(q) { q = (q || "").trim().toLowerCase().replace(/\s+/g, ""); if (!q) return null;
      return Store.all().find((v) => [v.ticket, v.vin, v.plate].some((f) => (f || "").toLowerCase().replace(/\s+/g, "").includes(q))) || null; },
    nextTicket() { let n = 2329; Store.all().forEach((v) => { const k = parseInt((v.ticket || "").split("-")[1], 10); if (k >= n) n = k + 1; }); return "TRK-" + n; },
    reset() { LS.del(STORE_KEY); },
    fromServer(x) {
      const h = Array.from({ length: 14 }, (_, k) => Math.max(0, Math.round((x.speed || 0) + Math.sin(k + x.ticket.length) * (x.speed ? 9 : 0))));
      return { ticket: x.ticket, name: x.name, carrier: x.carrier, type: x.type, vin: x.vin, plate: x.plate, driver: x.driver, phone: x.phone, from: x.origin, to: x.dest,
        customs: x.customs, status: x.status, slot: x.slot, pallets: [x.pallets_loaded, x.pallets_total], shipment: x.shipment, progress: +x.progress || 0, speed: x.speed || 0,
        fuel: x.fuel ?? 0, signal: x.signal ?? 0, temp: x.temp, gps: x.lat != null ? { lat: x.lat, lng: x.lng } : null, gpsTs: x.last_ping ? Date.parse(x.last_ping) : null,
        lastPing: Date.parse(x.last_ping || x.updated_at), eta: x.eta ? Date.parse(x.eta) : null, delay_reason: x.delay_reason, sample: x.sample, updated: Date.parse(x.updated_at),
        events: (x.events || []).map((e) => ({ ...e, at: Date.parse(e.at) })), history: h,
        stops: (x.stops || []).map((s) => ({ ar: s.place_ar, en: s.place_en, min: s.minutes, at: Date.parse(s.at), kind: s.kind })) };
    },
    async load() {
      const r = await api("/api/data", { action: "fleet" });
      if (!r.ok || !Array.isArray(r.data.vehicles)) return null;
      const list = r.data.vehicles.map(Store.fromServer); LS.set(STORE_KEY, list); return list;
    }
  };

  async function api(path, body, { timeout = 15000, method } = {}) {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(path, { method: method || (body ? "POST" : "GET"), signal: ctl.signal, credentials: "same-origin",
        headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
      clearTimeout(tm);
      if (res.status === 401 && !path.includes("/api/login") && !location.pathname.startsWith("/login")) { location.replace("/login"); return { ok: false, reason: "auth" }; }
      let data = {}; try { data = await res.json(); } catch {}
      return res.ok ? { ok: true, data } : { ok: false, reason: "http-" + res.status, data };
    } catch (e) { clearTimeout(tm); return { ok: false, reason: e.name === "AbortError" ? "timeout" : "network" }; }
  }
  const n8n = async (action, payload, o) => { const r = await api("/api/n8n", { action, ...payload }, o); if (r.ok && Array.isArray(r.data)) r.data = r.data[0]; return r; };
  const Outbox = {
    list: () => LS.get("rw_outbox", []),
    push(it) { const l = Outbox.list(); l.push({ ...it, at: Date.now() }); LS.set("rw_outbox", l); },
    async flush() { const l = Outbox.list(); if (!l.length) return 0; const keep = []; let sent = 0;
      for (const it of l) (await n8n(it.action, it.payload)).ok ? sent++ : keep.push(it); LS.set("rw_outbox", keep); return sent; }
  };
  const Auth = {
    user: () => { try { return JSON.parse(sessionStorage.getItem("rw_me") || "null"); } catch { return null; } },
    async load() { const r = await api("/api/me"); if (r.ok && r.data.user) { sessionStorage.setItem("rw_me", JSON.stringify(r.data.user)); return r.data.user; } return null; },
    async logout() { sessionStorage.removeItem("rw_me"); await api("/api/logout", {}); location.replace("/login"); }
  };

  function toast(msg, kind = "") {
    let h = document.getElementById("toasts"); if (!h) { h = document.createElement("div"); h.id = "toasts"; document.body.appendChild(h); }
    const el = document.createElement("div"); el.className = "toast " + kind; el.innerHTML = "<i></i><span></span>"; el.lastChild.textContent = msg;
    h.appendChild(el); setTimeout(() => { el.style.transition = ".3s"; el.style.opacity = 0; setTimeout(() => el.remove(), 300); }, 3200);
  }
  function modal({ title, body, json, okText, cancelText, danger }) {
    return new Promise((resolve) => {
      const bg = document.createElement("div"); bg.className = "modal-bg";
      bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3></h3><p class="muted" style="font-size:13.5px"></p>${json ? "<pre></pre>" : ""}
        <div class="acts"><button class="btn btn-ghost" data-x>${cancelText || t("cancel")}</button><button class="btn ${danger ? "btn-orange" : "btn-primary"}" data-ok>${okText || t("confirm")}</button></div></div>`;
      bg.querySelector("h3").textContent = title; bg.querySelector("p").textContent = body || "";
      if (json) bg.querySelector("pre").textContent = JSON.stringify(json, null, 2);
      const done = (v) => { bg.remove(); resolve(v); };
      bg.addEventListener("click", (e) => { if (e.target === bg || e.target.closest("[data-x]")) done(false); else if (e.target.closest("[data-ok]")) done(true); });
      document.body.appendChild(bg); bg.querySelector("[data-ok]").focus();
    });
  }
  async function copy(text) { try { await navigator.clipboard.writeText(text); } catch { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); } toast(t("copied") + " · " + text, "ok"); }

  const S = (p, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const ICON = {
    logo: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M12 2.5 3.5 7v10L12 21.5 20.5 17V7L12 2.5Zm0 2.3 6 3.2-6 3.2L6 8l6-3.2Zm-6.5 5 5.5 2.9v6.3l-5.5-2.9V9.8Zm7.5 9.2v-6.3l5.5-2.9v6.3L13 19Z"/></svg>',
    home: S('<path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/>'),
    box: S('<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/>'),
    truck: S('<path d="M2 6h12v10H2zM14 10h4l3 3v3h-7z"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>'),
    lift: S('<path d="M4 18V8h6l3 5v5M13 13h2M17 4v14M17 18h5M4 8V5"/><circle cx="6.5" cy="19" r="1.5"/><circle cx="12" cy="19" r="1.5"/>'),
    team: S('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.6 3.2-5.5 6.5-5.5s6 1.9 6.5 5.5M16 4.6a3.5 3.5 0 010 6.8M21.5 20c-.3-2.4-1.6-4-3.5-4.8"/>'),
    plus: S('<path d="M12 5v14M5 12h14"/>', 2.2), search: S('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
    copy: S('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/>'), globe: S('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/>'),
    out: S('<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>'), pin: S('<path d="M12 22s7-6.5 7-12a7 7 0 10-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>'),
    spark: S('<path d="M12 3l2 5.6L20 11l-6 2.4L12 19l-2-5.6L4 11l6-2.4z"/>'), bell: S('<path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0"/>'),
    send: S('<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>'), x: S('<path d="M18 6 6 18M6 6l12 12"/>'), target: S('<circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'),
    expand: S('<path d="M7 17 17 7M8 7h9v9"/>'), chev: S('<path d="m9 6 6 6-6 6"/>'), down: S('<path d="m6 9 6 6 6-6"/>'), pause: S('<path d="M9 5v14M15 5v14"/>'),
    plug: S('<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 01-12 0zM12 18v4"/>'), clock: S('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    chart: S('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'), rotL: S('<path d="M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8"/><path d="M3 3v5h5"/>'), rotR: S('<path d="M21 12a9 9 0 11-9-9 9 9 0 016.4 2.6L21 8"/><path d="M21 3v5h-5"/>'),
    check: S('<path d="M20 6 9 17l-5-5"/>'), shield: S('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'), doc: S('<path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6"/>'),
    minus: S('<path d="M5 12h14"/>', 2.2), dock: S('<path d="M3 21V8l9-5 9 5v13M7 21v-8h10v8M7 17h10"/>')
  };
  const ago = (ts) => { const s = Math.max(1, Math.round((Date.now() - ts) / 1000)), ar = lang() === "ar";
    if (s < 60) return ar ? `قبل ${s} ث` : `${s}s ago`; const mm = Math.round(s / 60); if (mm < 60) return ar ? `قبل ${mm} د` : `${mm}m ago`; const h = Math.round(mm / 60); return ar ? `قبل ${h} س` : `${h}h ago`; };
  const city = (c) => (CITIES[c] ? CITIES[c][lang()] : c);
  const cityShort = (c) => (CITIES[c] ? CITIES[c].short[lang() === "ar" ? 0 : 1] : c);
  const statusChip = (s) => ({ moving: "c-blue", stopped: "c-amber", loading: "c-blue", delayed: "c-red", atDock: "c-green", delivered: "c-green" }[s] || "");
  const customsChip = (s) => ({ cleared: "c-green", pending: "c-amber", held: "c-red" }[s] || "");
  const initials = (n) => (n || "?").split(" ").map((w) => w[0]).slice(0, 2).join("");
  const hue = (s) => { let h = 0; for (const ch of s || "") h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsl(${h} 45% 52%)`; };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function face(name, { hat = "#F0862B", size = 40 } = {}) {
    const skin = ["#E9B48A", "#C98F64", "#A8714B", "#F1C7A1"][(name || "").length % 4];
    return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#EEF1FB"/><path d="M8 38c1.5-7 6-10 12-10s10.5 3 12 10" fill="#3550C8"/><path d="M15 29l5 6 5-6" fill="#F5C04A"/>
      <circle cx="20" cy="19" r="7.5" fill="${skin}"/><path d="M11.5 16.5a8.5 8.5 0 0117 0z" fill="${hat}"/><rect x="10" y="15.6" width="20" height="2.4" rx="1.2" fill="${hat}"/>
      <circle cx="17.3" cy="20" r=".9" fill="#2B2B3A"/><circle cx="22.7" cy="20" r=".9" fill="#2B2B3A"/><path d="M17.8 23.2c1.3.9 3.1.9 4.4 0" stroke="#7A4B33" stroke-width="1" fill="none" stroke-linecap="round"/></svg>`;
  }
  function mountTopbar(active) {
    const u = Auth.user() || {};
    const bar = document.createElement("div");
    bar.innerHTML = `<header class="topbar"><a class="brand" href="/dashboard"><span class="brand-mark">${ICON.logo}</span><span><span data-i18n="appName"></span><small data-i18n="tagline"></small></span></a>
      <nav class="nav" style="margin-inline-start:18px"><a href="/dashboard" class="${active === "dash" ? "on" : ""}">${ICON.home}<span data-i18n="dashboard"></span></a><a href="/register-vehicle" class="${active === "reg" ? "on" : ""}">${ICON.plus}<span data-i18n="register"></span></a></nav>
      <div class="grow"></div><button class="btn btn-ghost btn-icon" title="AR / EN" id="tbLang">${ICON.globe}</button>
      <span class="avatar" style="background:#EEF1FB">${face(u.name, { size: 34 })}</span><button class="btn btn-ghost btn-icon" id="tbOut" title="Sign out">${ICON.out}</button></header>`;
    document.body.prepend(...bar.children);
    document.getElementById("tbLang").onclick = toggleLang; document.getElementById("tbOut").onclick = Auth.logout;
  }
  window.RW = { LS, cfg, saveCfg, t, lang, applyLang, toggleLang, CITIES, Store, api, n8n, Outbox, Auth, toast, modal, copy, ICON, ago, city, cityShort, statusChip, customsChip, initials, hue, esc, face, mountTopbar };
})();
