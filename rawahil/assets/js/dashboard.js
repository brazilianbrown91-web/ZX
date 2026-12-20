/* Rawahil dashboard — overview (3D yard), trucks, forklifts, team, assistant. */
import { createScene } from "./scene3d.js";
const RW = window.RW, I = RW.ICON, $ = (id) => document.getElementById(id), esc = RW.esc;
const ar = () => RW.lang() === "ar", tr = (a, e) => (ar() ? a : e);

const me = await RW.Auth.load(); if (!me) location.replace("/login");
let V = (await RW.Store.load()) || RW.Store.all();
const LIFTS = [
  { id: "FL-01", model: "E18", operator: "سامي الفارس", status: "staging", task: ["تجهيز SHP-78640", "Staging SHP-78640"], battery: 62, carrying: ["فارغة", "Empty"], moves: 49, speed: 15.5, charger: "C1" },
  { id: "FL-02", model: "E18", operator: "دانة العمري", status: "moving", task: ["نقل طبلية إلى D3", "Moving pallet to D3"], battery: 81, carrying: ["طبلية · SHP-78671", "Pallet · SHP-78671"], moves: 30, speed: 9.2, charger: "C2" },
  { id: "FL-03", model: "E20", operator: "ثامر المالكي", status: "charging", task: ["على الشاحن C3", "On charger C3"], battery: 18, carrying: ["فارغة", "Empty"], moves: 35, speed: 0, charger: "C3" }
];
const STAFF = [
  { name: "سامي الفارس", role: ["مشغّل رافعة", "Forklift operator"], shift: [6, 14], metric: 49, unit: "p", lift: "FL-01", grp: "floor", week: [38, 44, 41, 47, 49, 0, 0] },
  { name: "دانة العمري", role: ["مشغّلة رافعة", "Forklift operator"], shift: [14, 22], metric: 30, unit: "p", lift: "FL-02", grp: "floor", week: [32, 28, 35, 29, 30, 0, 0] },
  { name: "ثامر المالكي", role: ["مشغّل رافعة", "Forklift operator"], shift: [22, 30], metric: 35, unit: "p", lift: "FL-03", grp: "floor", week: [30, 36, 33, 31, 35, 0, 0] },
  { name: "نادية السبيعي", role: ["قائدة الأرصفة", "Dock lead"], shift: [6, 14], metric: 36, unit: "h", grp: "floor", week: [7, 8, 7, 7, 7, 0, 0] },
  { name: "وليد الحازمي", role: ["موظف البوابة", "Gate clerk"], shift: [12, 20], metric: 37, unit: "h", grp: "gate", week: [8, 7, 8, 7, 7, 0, 0] },
  { name: "عمر باحارث", role: ["مخلّص جمركي", "Customs broker"], shift: [9, 18], metric: 44, unit: "h", grp: "gate", week: [9, 9, 8, 9, 9, 0, 0] },
  { name: "ريم الغامدي", role: ["مشرفة العمليات", "Operations supervisor"], shift: [15, 23], metric: 41, unit: "h", grp: "floor", week: [8, 9, 8, 8, 8, 0, 0], off: false }
];
let selected = (V.find((v) => v.status === "loading") || V[0]).ticket, dockTab = "docks", fleetFilter = "all", teamFilter = "all", trackT = selected, detOpen = true;
const byId = (id) => V.find((v) => v.ticket === id) || LIFTS.find((l) => l.id === id);
const isLift = (id) => /^FL-/.test(id);
const inYard = (v) => v.slot && v.slot !== "map";

/* ---------- chrome ---------- */
const railIcons = [I.home, I.truck, I.lift, I.team, I.plus]; [...$("rail").querySelectorAll("button")].forEach((b, i) => (b.innerHTML = railIcons[i] || I.spark));
const tips = { ov: ["نظرة عامة", "Overview"], fleet: ["الشاحنات", "Trucks"], lifts: ["الرافعات", "Forklifts"], team: ["الفريق", "Team"] };
$("logo").innerHTML = I.logo; $("aiLogo").innerHTML = I.spark; $("sIc").outerHTML = I.search; $("bellIc").outerHTML = I.bell; $("langBtn").innerHTML = I.globe; $("out").innerHTML = I.out;
$("zIn").innerHTML = I.plus; $("zOut").innerHTML = I.minus; $("rL").innerHTML = I.rotL; $("rR").innerHTML = I.rotR; $("hm").innerHTML = I.home; $("aiX").innerHTML = I.x; $("aiSend").innerHTML = I.send;
$("meAv").innerHTML = RW.face(me?.name, { size: 34 }); $("meName").textContent = me?.name || "";
$("langBtn").onclick = RW.toggleLang; $("out").onclick = RW.Auth.logout;
setInterval(() => ($("clock").textContent = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })), 1000);
$("rail").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.go) location.href = b.dataset.go; else if (b.id === "railAi") openAI(); else show(b.dataset.v); };
function show(v) {
  document.querySelectorAll("[data-view]").forEach((el) => el.classList.toggle("hidden", el.dataset.view !== v));
  [...$("rail").querySelectorAll("[data-v]")].forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  ({ fleet: renderFleet, lifts: renderLifts, team: renderTeam }[v] || (() => {}))();
}

/* ---------- helpers ---------- */
const hav = (a, b) => { const R = 6371, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lng - a.lng) * r;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const pos = (v) => { if (v.gps) return v.gps; const A = RW.CITIES[v.from], B = RW.CITIES[v.to], p = v.progress || 0; return { lat: A.lat + (B.lat - A.lat) * p, lng: A.lng + (B.lng - A.lng) * p }; };
const kmLeft = (v) => Math.round(hav(pos(v), RW.CITIES[v.to]));
const eta = (v) => (v.status === "delivered" ? null : v.eta ? Math.max(0, Math.round((v.eta - Date.now()) / 60000)) : ["moving", "delayed", "stopped"].includes(v.status) ? Math.round((kmLeft(v) / Math.max(v.speed || 0, 70)) * 60) : null);
const fmtMin = (m) => (m == null ? "—" : m >= 60 ? `${Math.floor(m / 60)}${tr(" س ", "h ")}${m % 60}${tr(" د", "m")}` : `${m}${tr(" د", " min")}`);
const clock = (offMin) => new Date(Date.now() + offMin * 60000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const dockOf = (v) => (v.slot || "").startsWith("dock") ? "D" + v.slot.split("-")[1] : null;
const gps = (v) => { const age = Date.now() - (v.gpsTs || v.lastPing); if (age > 300000) return ["c-red", tr("GPS منقطع", "GPS offline")]; if (v.signal <= 2) return ["c-amber", tr("إشارة ضعيفة", "Weak signal")]; return ["c-green", tr("GPS متصل", "GPS online")]; };
const liftSt = { staging: ["c-blue", ["تجهيز", "Staging"]], moving: ["c-green", ["يتحرك", "Moving"]], charging: ["c-amber", ["يشحن", "Charging"]], paused: ["", ["متوقفة", "Paused"]] };
const lSt = (l) => [liftSt[l.status][0], liftSt[l.status][1][ar() ? 0 : 1]];
const statusLine = (v) => ({ loading: tr(`يرجع إلى الرصيف ${dockOf(v)}`, `Backing up to ${dockOf(v)}`), atDock: tr(`تفريغ على الرصيف ${dockOf(v)}`, `Unloading at ${dockOf(v)}`),
  delayed: v.delay_reason || tr("متأخرة", "Delayed"), delivered: tr(`سُلّمت في ${RW.cityShort(v.to)}`, `Delivered in ${RW.cityShort(v.to)}`), stopped: tr("متوقفة — بانتظار التخليص", "Stopped — awaiting clearance"),
  moving: tr(`متجهة إلى ${RW.cityShort(v.to)} · ${kmLeft(v)} كم`, `To ${RW.cityShort(v.to)} · ${kmLeft(v)} km`) }[v.status] || "");

/* ---------- 3D scene ---------- */
const scene = createScene($("stage"), { onSelect: (id) => { selected = id; detOpen = true; if (!isLift(id)) trackT = id; renderPanels(); } });
const sceneData = () => scene.setData({ trucks: V.filter(inYard), lifts: LIFTS });
sceneData(); scene.select(selected);
$("zIn").onclick = () => scene.zoom(.75); $("zOut").onclick = () => scene.zoom(1.33); $("rL").onclick = () => scene.rotate(1); $("rR").onclick = () => scene.rotate(-1); $("hm").onclick = () => scene.home();
const tagEls = new Map();
scene.onFrame(() => {
  const want = new Set([selected, ...V.filter((v) => inYard(v) && v.status === "loading").map((v) => v.ticket)].filter((id) => scene.has(id)));
  for (const [id, el] of tagEls) if (!want.has(id)) { el.remove(); tagEls.delete(id); }
  want.forEach((id) => { let el = tagEls.get(id); const o = byId(id);
    if (!el) { el = document.createElement("div"); el.className = "tag"; $("tags").appendChild(el); tagEls.set(id, el); }
    const txt = isLift(id) ? `${id} <em>${lSt(o)[1]}</em>` : `${id} <em>${RW.t(o.status)}</em>`; if (el._t !== txt) { el.innerHTML = txt; el._t = txt; }
    el.classList.toggle("soft", id !== selected);
    const p = scene.screenPos(id, isLift(id) ? .4 : .6); if (!p) { el.style.display = "none"; return; }
    el.style.display = ""; el.style.transform = `translate(${p.x - el.offsetWidth / 2}px,${p.y - el.offsetHeight - 6}px)`; });
});

/* ---------- search ---------- */
const q = $("q"), sugg = $("sugg"); let hl = 0, res = [];
const norm = (s) => (s || "").toLowerCase().replace(/\s+/g, "");
q.addEventListener("input", () => {
  const s = norm(q.value); if (!s) return sugg.classList.add("hidden");
  res = [...V.filter((v) => norm([v.ticket, v.vin, v.plate, v.driver, v.shipment].join("|")).includes(s)), ...LIFTS.filter((l) => norm(l.id + l.operator).includes(s))].slice(0, 7); hl = 0;
  sugg.innerHTML = res.length ? res.map((o, i) => { const L = isLift(o.id || ""), id = o.ticket || o.id;
    return `<button data-id="${id}" class="${i === hl ? "hl" : ""}"><span class="chip ${L ? "c-orange" : "c-blue"}" style="width:28px;justify-content:center;padding:0">${L ? I.lift : I.truck}</span>
      <span style="flex:1;min-width:0"><b class="num">${id}</b> <span class="muted">· ${esc(L ? o.operator : o.plate)}</span><br><span class="dim num" style="font-size:11px">${L ? o.model : o.vin}</span></span>
      <span class="chip ${L ? lSt(o)[0] : RW.statusChip(o.status)}">${L ? lSt(o)[1] : RW.t(o.status)}</span></button>`; }).join("")
    : `<div class="muted" style="padding:10px;font-size:12.5px">${tr("لا توجد نتائج مطابقة", "No matches")}</div>`;
  sugg.classList.remove("hidden");
});
q.addEventListener("keydown", (e) => {
  if (["ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); hl = (hl + (e.key === "ArrowDown" ? 1 : -1) + res.length) % Math.max(res.length, 1); [...sugg.children].forEach((b, i) => b.classList.toggle("hl", i === hl)); }
  if (e.key === "Enter") { e.preventDefault(); const o = res[hl] || RW.Store.find(q.value); if (o) go(o.ticket || o.id); else RW.toast(tr("لا توجد شاحنة بهذا الرقم أو اللوحة", "No truck with that ticket or plate"), "warn"); }
  if (e.key === "Escape") { sugg.classList.add("hidden"); q.blur(); }
});
sugg.addEventListener("mousedown", (e) => { const b = e.target.closest("[data-id]"); if (b) { e.preventDefault(); go(b.dataset.id); } });
q.addEventListener("blur", () => setTimeout(() => sugg.classList.add("hidden"), 120));
document.addEventListener("keydown", (e) => { if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); } });
function go(id) {
  q.value = ""; sugg.classList.add("hidden"); q.blur(); selected = id; detOpen = true; if (!isLift(id)) trackT = id;
  const o = byId(id);
  if (isLift(id) || inYard(o)) { show("ov"); scene.focus(id); }
  else { show("fleet"); setTimeout(() => { const p = pos(o); map && map.flyTo([p.lat, p.lng], 8, { duration: 1 }); }, 120); RW.toast(tr(`${id} على الطريق — عرضتها على الخريطة`, `${id} is on the road — shown on the map`)); }
  renderPanels();
}

/* ---------- overview panels ---------- */
function renderTop() {
  const onSite = V.filter(inYard).length, inbound = V.filter((v) => v.to === "RUH" && v.status === "moving").length, docked = V.filter((v) => dockOf(v)).length;
  $("hubSub").textContent = tr(`70% ممتلئ · ${docked}/3 أرصفة مشغولة`, `70% full · ${docked}/3 docked`);
  const k = [[I.box, tr("المخزون المتوفر", "Stock on hand"), "1,263", "+4", tr("طبلية · RUH-01", "pallets · RUH-01")],
    [I.truck, tr("الشاحنات في الموقع", "Trucks on site"), onSite, `+${inbound}`, tr(`${inbound} في الطريق إلينا`, `${inbound} inbound`)],
    [I.clock, tr("التسليم في الموعد", "On-time delivery"), "96.4%", "+0.8%", tr("آخر 30 يوماً", "last 30 days")]];
  $("kpis").innerHTML = k.map(([ic, l, n, d, s]) => `<div class="kpi"><span class="ic">${ic}</span><div><small>${l}</small><b>${n}</b><span class="up">↑ ${d}</span><span class="sub">${s}</span></div></div>`).join("");
}
function renderDet() {
  const el = $("det"); el.classList.toggle("hidden", !detOpen); if (!detOpen) return;
  const o = byId(selected); if (!o) return;
  const tools = `<div class="tools"><button data-a="focus" title="${RW.t("locate")}">${I.target}</button><button data-a="open" title="Open">${I.expand}</button><button data-a="close" title="Close">${I.x}</button></div>`;
  if (isLift(selected)) {
    const [c, s] = lSt(o);
    el.innerHTML = `<div class="hd"><span class="thumb">${I.lift}</span><div><div class="over">${tr("رافعة شوكية · RUH-01", "Forklift · RUH-01")}</div><h4>${o.id}</h4><div class="who">${esc(o.operator)} · ${o.model}</div></div>${tools}</div>
      <div class="st"><span class="chip ${c}">${s}</span>${esc(o.task[ar() ? 0 : 1])}</div>
      <div class="prog"><div class="bar"><i style="width:${o.battery}%;background:${o.battery < 25 ? "var(--red)" : "var(--green)"}"></i></div><span>${tr("البطارية", "Battery")} ${o.battery}%</span></div>
      <dl class="kv"><dt>${tr("الحمولة", "Carrying")}</dt><dd>${esc(o.carrying[ar() ? 0 : 1])}</dd><dt>${tr("الحركات اليوم", "Moves today")}</dt><dd class="num">${o.moves}</dd>
        <dt>${tr("السرعة", "Speed")}</dt><dd class="num">${o.speed} km/h</dd><dt>${tr("الشاحن", "Charger")}</dt><dd>${o.charger}</dd><dt>${tr("الموقع", "Site")}</dt><dd>${tr("مركز الرياض", "Riyadh Hub")}</dd></dl>
      <div class="acts"><button class="btn btn-soft btn-sm" data-a="stop">${I.pause}${o.status === "paused" ? tr("استئناف", "Resume") : tr("إيقاف", "Stop")}</button><button class="btn btn-soft btn-sm" data-a="charge">${I.plug}${tr("إرسال للشحن", "Send to charge")}</button></div>`;
  } else {
    const d = dockOf(o), [pl, pt] = o.pallets || [0, 0], [gc, gl] = gps(o);
    const over = o.to === "RUH" ? tr("شاحنة واردة · RUH-01", "Inbound truck · RUH-01") : o.from === "RUH" ? tr("شاحنة صادرة · RUH-01", "Outbound truck · RUH-01") : tr("على الطريق", "On the road");
    const prog = d ? [pl / pt * 100, tr(`${pl}/${pt} طبلية`, `${pl}/${pt} pallets`)] : [(o.progress || 0) * 100, `${Math.round((o.progress || 0) * 100)}% ${tr("من المسار", "of route")}`];
    el.innerHTML = `<div class="hd"><span class="thumb" style="color:${o.type === "general" ? "var(--purple)" : "var(--blue)"}">${I.truck}</span><div><div class="over">${over}</div><h4>${o.ticket}</h4><div class="who">${esc(o.driver)} · ${esc(o.carrier || "")}</div></div>${tools}</div>
      <div class="st"><span class="chip ${RW.statusChip(o.status)}">${RW.t(o.status)}</span>${esc(statusLine(o))}</div>
      <div class="prog"><div class="bar"><i style="width:${prog[0]}%"></i></div><span>${prog[1]}</span></div>
      <dl class="kv"><dt>${tr("الشحنة", "Shipment")}</dt><dd class="num">${o.shipment || "—"}</dd><dt>${tr("من", "From")}</dt><dd>${esc(RW.cityShort(o.from))}</dd>
        <dt>${tr("اللوحة", "Plate")}</dt><dd>${esc(o.plate)}</dd><dt>${tr("السرعة", "Speed")}</dt><dd class="num">${o.speed} km/h</dd>
        <dt>${tr("الجمارك", "Customs")}</dt><dd><span class="chip ${RW.customsChip(o.customs)}">${RW.t(o.customs)}</span></dd>
        <dt>${o.type === "reefer" ? tr("حرارة الحاوية", "Reefer temp") : "GPS"}</dt><dd>${o.type === "reefer" ? `<span class="num">${o.temp}°C</span>` : `<span class="chip ${gc}">${gl}</span>`}</dd>
        <dt>${tr("الوصول المتوقع", "ETA")}</dt><dd class="num">${o.status === "delivered" ? "✓" : o.eta ? new Date(o.eta).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : fmtMin(eta(o))}</dd><dt>${tr("آخر تحديث", "Updated")}</dt><dd>${RW.ago(o.updated || o.lastPing)}</dd></dl>
      <div class="acts"><button class="btn btn-primary btn-sm" data-a="status" style="grid-column:1/-1">${I.check}${tr("تحديث الحالة", "Update status")}</button><button class="btn btn-soft btn-sm" data-a="alert">${I.bell}${tr("إبلاغ بالبريد", "Email alert")}</button><button class="btn btn-soft btn-sm" data-a="ask">${I.spark}${RW.t("ask")}</button></div>`;
  }
}
$("det").onclick = (e) => { const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return; const o = byId(selected);
  if (a === "close") { detOpen = false; scene.select(null); renderDet(); }
  if (a === "focus") go(selected);
  if (a === "open") show(isLift(selected) ? "lifts" : "fleet");
  if (a === "ask") openAI(selected);
  if (a === "status") statusDialog(o);
  if (a === "alert") sendAlert(o, tr(`تحديث مطلوب للشحنة ${o.ticket}: يرجى تأكيد الحالة والوقت المتوقع.`, `Update needed for ${o.ticket}: please confirm status and ETA.`));
  if (a === "stop") { const was = o.status; approve({ ticket_id: "TRK-0000", lift_id: o.id, alert: { channel: "floor", severity: "medium", message: was === "paused" ? `استئناف ${o.id}` : `إيقاف مؤقت للرافعة ${o.id} بطلب من ${me?.name}` } },
      tr(`${was === "paused" ? "استئناف" : "إيقاف"} الرافعة ${o.id}؟`, `${was === "paused" ? "Resume" : "Stop"} ${o.id}?`)).then((ok) => { if (ok) { o.status = was === "paused" ? "staging" : "paused"; o.speed = 0; renderPanels(); } }); }
  if (a === "charge") approve({ ticket_id: "TRK-0000", lift_id: o.id, alert: { channel: "floor", severity: "low", message: `إرسال ${o.id} إلى الشاحن ${o.charger}` } }, tr(`إرسال ${o.id} إلى الشاحن؟`, `Send ${o.id} to charge?`))
      .then((ok) => { if (ok) { o.status = "charging"; o.task = [`على الشاحن ${o.charger}`, `On charger ${o.charger}`]; o.speed = 0; renderPanels(); } });
};
function renderAlert() {
  const v = V.find((x) => x.customs === "held"), el = $("alert"); if (!v) return el.classList.add("hidden");
  const cs = (v.stops || []).find((s) => s.kind === "customs"), mins = cs ? cs.min : 60;
  el.classList.remove("hidden");
  el.innerHTML = `<span class="ic">${I.bell}</span><span style="flex:1"><b>${tr("تأخير جمركي", "Customs delay")}</b> — <span class="num">${v.ticket}</span> ${tr(`محجوزة منذ ${mins} دقيقة في منفذ البطحاء`, `held ${mins} min at Al Batha`)}</span>
    <button class="btn btn-ghost btn-sm" data-a="loc">${RW.t("locate")}</button><button class="btn btn-orange btn-sm" data-a="notify">${tr("إشعار المخلّص", "Notify broker")}</button>`;
  el.querySelector('[data-a="loc"]').onclick = () => go(v.ticket);
  el.querySelector('[data-a="notify"]').onclick = () => sendAlert(v, tr(`الشحنة ${v.ticket} محجوزة منذ ${mins} دقيقة في منفذ البطحاء. نحتاج متابعة البيان ${v.shipment}.`, `${v.ticket} held ${mins} min at Al Batha. Please follow up on ${v.shipment}.`), "customs_broker");
}
function renderTrack() {
  const v = V.find((x) => x.ticket === trackT) || V[0];
  const idx = v.status === "loading" ? 2 : v.status === "atDock" ? 2 : v.customs !== "cleared" ? 3 : v.progress >= 1 ? 4 : 3;
  const st = [[I.check, tr("تأكيد الطلب", "Order confirmed"), clock(-300)], [I.box, tr("التجهيز", "Picked"), clock(-190)],
    [I.dock, v.status === "loading" || v.status === "atDock" ? tr(`التحميل ${v.pallets[0]}/${v.pallets[1]}`, `Loading ${v.pallets[0]}/${v.pallets[1]}`) : tr("التحميل", "Loading"), clock(-70)],
    [I.truck, v.customs !== "cleared" ? tr("التخليص الجمركي", "Customs") : tr("في الطريق", "In transit"), idx >= 3 ? clock(-25) : "—"], [I.pin, tr("التسليم", "Delivered"), idx >= 3 && eta(v) ? clock(eta(v)) : "—"]];
  $("trk").innerHTML = `<div class="hd"><b>${I.truck}${tr("تتبع الشحنة", "Shipment tracking")}</b><select id="trkSel">${V.map((x) => `<option value="${x.ticket}" ${x.ticket === v.ticket ? "selected" : ""}>${x.ticket} · ${esc(x.carrier || x.driver)}</option>`).join("")}</select></div>
    <div class="steps"><span class="fill" style="width:${idx * 20}%"></span>${st.map(([ic, n, t], i) => `<div class="stp ${i < idx ? "done" : i === idx ? "cur" : ""}"><i>${i < idx ? I.check : ic}</i><b>${n}</b><small>${t}</small></div>`).join("")}</div>`;
  $("trkSel").onchange = (e) => { trackT = e.target.value; renderTrack(); };
  $("ship").innerHTML = `<div class="r"><span class="tr">${I.truck}</span><div style="min-width:0"><div class="id">#${v.shipment}</div><div class="muted" style="font-size:11.5px">${tr("من", "From")}: ${esc(RW.cityShort(v.from))}</div></div></div>
    <div class="r" style="justify-content:space-between"><span class="chip ${RW.statusChip(v.status)}">${RW.t(v.status)}</span><span class="num muted" style="font-size:11.5px">${dockOf(v) ? dockOf(v) + " · " + tr(`${v.pallets[1] - v.pallets[0]} متبقية`, `${v.pallets[1] - v.pallets[0]} left`) : fmtMin(eta(v))}</span></div>
    <button class="btn btn-ghost btn-sm" data-go="${v.ticket}">${RW.t("locate")}</button>`;
  $("ship").querySelector("[data-go]").onclick = () => go(v.ticket);
}
function renderDocks() {
  const docked = V.filter(dockOf), stopsV = V.find((x) => x.ticket === selected) || V.find((x) => x.ticket === trackT) || V[0];
  const tabs = [["docks", tr("الأرصفة", "Docks"), `${docked.length}/3`], ["lifts", tr("الرافعات", "Forklifts"), `${LIFTS.filter((l) => l.status !== "charging").length}/3`],
    ["trucks", tr("الشاحنات", "Trucks"), V.filter(inYard).length], ["log", tr("السجل", "Log"), ""], ["stops", tr("التوقفات", "Stops"), ""]];
  $("tabs").innerHTML = tabs.map(([k, n, c]) => `<button data-t="${k}" class="${dockTab === k ? "on" : ""}">${n}<span>${c}</span></button>`).join("");
  const row = (k1, k2, dot, t, chip, m, id) => `<div class="row" data-id="${id || ""}"><div class="k"><b>${k1}</b><small>${k2}</small></div><div class="t"><i style="background:${dot}"></i>${t}</div>${chip}<span class="m">${m}</span>${I.chev}</div>`;
  let h = "";
  if (dockTab === "docks") h = [1, 2, 3].map((n) => { const v = V.find((x) => x.slot === "dock-" + n);
    return v ? row(tr(`رصيف ${n}`, `Dock ${n}`), "RUH-01", "var(--blue)", `<span class="num">${v.ticket}</span> · ${esc(v.carrier)}`, `<span class="chip ${RW.statusChip(v.status)}">${RW.t(v.status)}</span>`, v.status === "loading" ? tr("4 د", "4 min") : tr(`${v.pallets[1] - v.pallets[0]} متبقية`, `${v.pallets[1] - v.pallets[0]} left`), v.ticket)
      : row(tr(`رصيف ${n}`, `Dock ${n}`), "RUH-01", "var(--green)", `<span class="muted">${tr("متاح", "Available")}</span>`, `<span class="chip c-green">${tr("فارغ", "Free")}</span>`, "—"); }).join("");
  if (dockTab === "lifts") h = LIFTS.map((l) => row(l.id, l.model, l.battery < 25 ? "var(--red)" : "var(--green)", esc(l.operator), `<span class="chip ${lSt(l)[0]}">${lSt(l)[1]}</span>`, `${l.battery}%`, l.id)).join("");
  if (dockTab === "trucks") h = V.filter(inYard).map((v) => row(v.ticket.slice(4), dockOf(v) || tr("البوابة", "Gate"), v.type === "general" ? "var(--purple)" : "var(--blue)", esc(v.driver), `<span class="chip ${RW.statusChip(v.status)}">${RW.t(v.status)}</span>`, `${v.speed} km/h`, v.ticket)).join("");
  if (dockTab === "log") { const ev = (stopsV.events || []), kn = { created: tr("تسجيل", "Created"), status: tr("تحديث", "Update"), delay: tr("تأخير", "Delay"), test: tr("اختبار", "Test") };
    h = ev.length ? ev.map((e) => row(kn[e.kind] || e.kind, RW.ago(e.at), e.kind === "delay" ? "var(--red)" : "var(--blue)", esc(e.reason || e.note || RW.t(e.status) || ""),
      e.notified === false ? `<span class="chip c-amber">${tr("بريد بالانتظار", "Email queued")}</span>` : e.notified_at ? `<span class="chip c-green">${tr("أُرسل بريد", "Emailed")}</span>` : "", esc((e.by_user || "").split(" ")[0]), stopsV.ticket)).join("")
      : `<p class="muted" style="font-size:12.5px;padding:12px 6px">${tr("لا يوجد سجل بعد.", "No history yet.")}</p>`; }
  if (dockTab === "stops") { const s = (stopsV.stops || []).slice().sort((a, b) => b.at - a.at);
    h = s.length ? s.map((x) => row(`${x.min} ${tr("د", "min")}`, RW.ago(x.at), x.min > 60 ? "var(--red)" : "var(--blue)", esc(ar() ? x.ar : x.en), x.min > 60 ? `<span class="chip c-red">${tr("طويل", "Long")}</span>` : "", stopsV.ticket.slice(4), stopsV.ticket)).join("")
      : `<p class="muted" style="font-size:12.5px;padding:12px 6px">${tr(`لا توجد توقفات مسجّلة لـ ${stopsV.ticket} بعد.`, `No stops logged for ${stopsV.ticket} yet.`)}</p>`; }
  $("rows").innerHTML = h;
}
$("tabs").onclick = (e) => { const b = e.target.closest("[data-t]"); if (b) { dockTab = b.dataset.t; renderDocks(); } };
$("rows").onclick = (e) => { const r = e.target.closest("[data-id]"); if (r && r.dataset.id) go(r.dataset.id); };
function renderPanels() { renderTop(); renderDet(); renderAlert(); renderTrack(); renderDocks(); scene.select(detOpen ? selected : null); }

/* ---------- approvals → n8n ---------- */
async function approve(payload, title) {
  const ok = await RW.modal({ title, body: tr("سيُرسل هذا الطلب إلى n8n بعد موافقتك. راجع البيانات أولاً.", "This will be sent to n8n after you approve. Review it first."), json: payload, danger: true });
  if (!ok) { RW.toast(tr("أُلغي — لم يُرسل شيء", "Cancelled — nothing was sent")); return false; }
  const r = await RW.n8n("send_alert", payload);
  if (r.ok) RW.toast(RW.t("synced"), "ok"); else { RW.Outbox.push({ action: "send_alert", payload }); RW.toast(RW.t("offline"), "warn"); }
  const log = RW.LS.get("rw_alerts", []); log.unshift({ ...payload, at: Date.now(), ok: r.ok }); RW.LS.set("rw_alerts", log.slice(0, 50));
  return true;
}
const sendAlertN8n = (v, message, channel = "driver") => approve({ ticket_id: v.ticket, alert: { channel, severity: v.customs === "held" || v.status === "delayed" ? "high" : "medium", message }, context: snapshot(v) },
  channel === "customs_broker" ? tr("إرسال إشعار للمخلّص الجمركي", "Notify the customs broker") : tr(`إرسال تنبيه إلى ${v.driver}`, `Alert ${v.driver}`));
async function sendAlert(v, message, channel = "ops") {
  const payload = { ticket: v.ticket, status: v.status, reason: channel === "customs_broker" ? tr("متابعة جمركية", "Customs follow-up") : tr("تنبيه تشغيلي", "Operations alert"), note: message, notify: true };
  const ok = await RW.modal({ title: tr(`إرسال تنبيه بالبريد عن ${v.ticket}`, `Email an alert about ${v.ticket}`), body: tr("يُسجّل التنبيه في سجل الشحنة ويُرسل فوراً إلى بريد التنبيهات عبر n8n.", "The alert is logged on the shipment and emailed right away through n8n."), json: payload, danger: true });
  if (!ok) return RW.toast(tr("أُلغي — لم يُرسل شيء", "Cancelled — nothing was sent"));
  const r = await RW.api("/api/data", { action: "update_status", ...payload });
  if (!r.ok) return RW.toast(tr("تعذّر الحفظ، حاول مرة أخرى", "Couldn't save, try again"), "err");
  RW.toast(r.data.emailed ? tr("سُجّل التنبيه وبدأ إرسال البريد", "Logged — email on its way") : tr("سُجّل التنبيه، وسيُرسل البريد في الدورة القادمة", "Logged — email will go out on the next run"), "ok"); refresh();
}
const REASONS = () => [tr("حجز جمركي", "Customs hold"), tr("مستندات ناقصة", "Missing documents"), tr("عطل في الشاحنة", "Truck breakdown"), tr("ازدحام أو حادث على الطريق", "Traffic or accident"),
  tr("انتظار رصيف فارغ", "Waiting for a free dock"), tr("تأخر التحميل من المورّد", "Supplier loading late"), tr("ظروف جوية", "Weather"), tr("سبب آخر", "Other")];
function statusDialog(v) {
  const opts = [["gate", tr("وصلت البوابة", "Arrived at gate")], ["dock-1", tr("على الرصيف D1", "At dock D1")], ["dock-2", tr("على الرصيف D2", "At dock D2")], ["dock-3", tr("على الرصيف D3", "At dock D3")],
    ["loading", tr("بدأ التحميل / التفريغ", "Loading / unloading started")], ["moving", tr("غادرت — في الطريق", "Departed — on the road")], ["delayed", tr("تأخير (مع السبب)", "Delayed (with reason)")], ["delivered", tr("تم التسليم", "Delivered")]];
  const bg = document.createElement("div"); bg.className = "modal-bg";
  bg.innerHTML = `<div class="modal"><h3>${tr("تحديث حالة", "Update status")} <span class="num">${v.ticket}</span></h3><p class="muted" style="font-size:13px">${esc(v.driver)} · ${esc(v.plate)}</p>
    <div class="field" style="margin-top:14px"><label>${tr("الحالة الجديدة", "New status")}</label><select class="input" id="sdSt">${opts.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></div>
    <div id="sdDelay" class="hidden"><div class="field" style="margin-top:12px"><label>${tr("سبب التأخير", "Reason")}</label><select class="input" id="sdRs">${REASONS().map((r) => `<option>${r}</option>`).join("")}</select></div>
      <div class="field" style="margin-top:12px"><label>${tr("التأخير المتوقع (دقائق)", "Expected delay (minutes)")}</label><input class="input num" id="sdMin" type="number" min="0" value="60"></div></div>
    <div class="field" style="margin-top:12px"><label>${tr("ملاحظة (تظهر في السجل والبريد)", "Note (shown in log and email)")}</label><textarea class="input" id="sdNote" rows="2"></textarea></div>
    <label style="display:flex;gap:8px;align-items:center;font-size:12.5px;margin-top:12px"><input type="checkbox" id="sdMail"> ${tr("إرسال بريد لفريق العمليات", "Email the operations team")}</label>
    <div class="acts"><button class="btn btn-ghost" data-x>${RW.t("cancel")}</button><button class="btn btn-primary" data-ok>${tr("حفظ التحديث", "Save update")}</button></div></div>`;
  document.body.appendChild(bg);
  const st = bg.querySelector("#sdSt"), dl = bg.querySelector("#sdDelay"), mail = bg.querySelector("#sdMail");
  st.value = v.status === "delayed" ? "delayed" : v.slot && v.slot !== "map" && v.slot !== "road" ? v.slot : v.status === "loading" ? "loading" : "moving";
  const sync = () => { dl.classList.toggle("hidden", st.value !== "delayed"); if (st.value === "delayed") { mail.checked = true; mail.disabled = true; } else mail.disabled = false; }; st.onchange = sync; sync();
  bg.addEventListener("click", async (e) => {
    if (e.target === bg || e.target.closest("[data-x]")) return bg.remove();
    if (!e.target.closest("[data-ok]")) return;
    const k = st.value, p = { ticket: v.ticket, note: bg.querySelector("#sdNote").value.trim() || null, notify: mail.checked };
    if (k === "gate") Object.assign(p, { status: "stopped", slot: "gate" });
    else if (k.startsWith("dock")) Object.assign(p, { status: "atDock", slot: k });
    else if (k === "loading") Object.assign(p, { status: "loading", slot: v.slot && v.slot.startsWith("dock") ? v.slot : "dock-1" });
    else if (k === "moving") Object.assign(p, { status: "moving", slot: "road" });
    else if (k === "delivered") Object.assign(p, { status: "delivered", slot: "map" });
    else { const m = +bg.querySelector("#sdMin").value || 0; Object.assign(p, { status: "delayed", reason: bg.querySelector("#sdRs").value, minutes: m, eta: new Date(Math.max(Date.now(), v.eta || Date.now()) + m * 60000).toISOString() }); }
    e.target.closest("[data-ok]").disabled = true;
    const r = await RW.api("/api/data", { action: "update_status", ...p });
    bg.remove();
    if (!r.ok) return RW.toast(tr("تعذّر حفظ التحديث", "Couldn't save the update"), "err");
    RW.toast(p.status === "delayed" || p.notify ? (r.data.emailed ? tr("حُفظ — والبريد في طريقه لفريق العمليات", "Saved — email on its way") : tr("حُفظ — سيُرسل البريد خلال دقائق", "Saved — email within minutes")) : tr("تم تحديث الحالة", "Status updated"), "ok");
    refresh();
  });
}
const snapshot = (v) => ({ ticket: v.ticket, plate: v.plate, vin: v.vin, driver: v.driver, carrier: v.carrier, type: v.type, status: v.status, customs: v.customs, shipment: v.shipment,
  route: { from: v.from, to: v.to }, progress: +(v.progress || 0).toFixed(2), speed_kmh: v.speed, fuel_pct: v.fuel, temp_c: v.temp ?? null, signal: v.signal, dock: dockOf(v),
  pallets: v.pallets, position: pos(v), distance_left_km: kmLeft(v), eta_minutes: eta(v), last_ping: new Date(v.gpsTs || v.lastPing).toISOString(),
  stops: (v.stops || []).map((s) => ({ place: s.en, minutes: s.min, at: new Date(s.at).toISOString(), kind: s.kind })) });

/* ---------- trucks page ---------- */
let map = null, mk = {};
function renderFleet() {
  $("fleetSub").textContent = tr(`${V.length} شاحنات · ${V.filter((v) => v.status === "moving").length} على الطريق الآن`, `${V.length} trucks · ${V.filter((v) => v.status === "moving").length} on the road`);
  const F = [["all", tr("الكل", "All")], ["moving", tr("على الطريق", "On the road")], ["site", tr("في الموقع", "On site")], ["customs", tr("جمارك", "Customs")]];
  $("fSeg").innerHTML = F.map(([k, n]) => `<button data-f="${k}" class="${fleetFilter === k ? "on" : ""}">${n}</button>`).join("");
  $("addBtn").innerHTML = I.plus + RW.t("register");
  const f = { all: () => true, moving: (v) => v.status === "moving", site: inYard, customs: (v) => v.customs !== "cleared" }[fleetFilter];
  $("fleetCards").innerHTML = V.filter(f).map((v) => { const [gc, gl] = gps(v), h = v.history || [0, 0], mx = Math.max(100, ...h), pts = h.map((y, i) => `${(i * 260 / (h.length - 1)).toFixed(1)},${(34 - y / mx * 30).toFixed(1)}`).join(" ");
    return `<div class="card tile"><div class="hd"><span class="thumb" style="width:40px;height:40px;border-radius:11px;background:var(--bg2);display:grid;place-items:center;color:${v.type === "general" ? "var(--purple)" : "var(--blue)"}">${I.truck}</span>
      <div><b class="num">${v.ticket}</b><small>${esc(v.name)} · ${esc(v.plate)}</small></div><span class="chip ${RW.statusChip(v.status)}">${RW.t(v.status)}</span></div>
      <div class="mx"><div><span>${tr("السرعة", "Speed")}</span><b>${v.speed}</b></div><div><span>${tr("الوقود", "Fuel")}</span><b>${v.fuel}%</b></div><div><span>${tr("المتبقي", "Left")}</span><b>${inYard(v) ? "—" : kmLeft(v) + " km"}</b></div></div>
      <svg class="spark" viewBox="0 0 260 36" preserveAspectRatio="none"><polyline points="0,36 ${pts} 260,36" fill="rgba(47,91,234,.08)"/><polyline points="${pts}" fill="none" stroke="#2F5BEA" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:12px"><span class="chip ${gc}">${gl}</span><span class="dim">${RW.ago(v.gpsTs || v.lastPing)}</span></div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:12.5px"><span class="avatar" style="width:26px;height:26px">${RW.face(v.driver, { size: 26 })}</span>${esc(v.driver)}<span class="muted" style="margin-inline-start:auto">${esc(RW.cityShort(v.from))} ← ${esc(RW.cityShort(v.to))}</span></div>
      <div class="acts"><button class="btn btn-soft btn-sm" data-go="${v.ticket}">${I.pin}${RW.t("track")}</button><button class="btn btn-soft btn-sm" data-al="${v.ticket}">${I.check}${tr("تحديث الحالة", "Update")}</button></div></div>`; }).join("");
  if (!map && window.L) {
    map = L.map("fleetMap", { zoomControl: true, attributionControl: true }).fitBounds([[18.5, 35], [31.8, 52.5]]);
    L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", { subdomains: "abcd", maxZoom: 19, attribution: "&copy; OpenStreetMap &copy; CARTO" }).addTo(map);
  }
  if (map) { setTimeout(() => map.invalidateSize(), 50);
    V.forEach((v) => { const p = pos(v), col = v.status === "delayed" ? "#E5484D" : v.type === "general" ? "#6A4DE0" : "#2F5BEA";
      const icon = L.divIcon({ className: "", iconSize: [28, 28], iconAnchor: [14, 14], html: `<div style="display:flex;flex-direction:column;align-items:center;gap:3px"><div class="mpin" style="background:${col}">${I.truck}</div><span class="mlab">${v.ticket}</span></div>` });
      mk[v.ticket] ? mk[v.ticket].setLatLng([p.lat, p.lng]).setIcon(icon) : (mk[v.ticket] = L.marker([p.lat, p.lng], { icon }).addTo(map).on("click", () => { selected = v.ticket; trackT = v.ticket; openAI(v.ticket); })); }); }
}
$("fSeg").onclick = (e) => { const b = e.target.closest("[data-f]"); if (b) { fleetFilter = b.dataset.f; renderFleet(); } };
$("fleetCards").onclick = (e) => { const g = e.target.closest("[data-go]"), a = e.target.closest("[data-al]"); if (g) go(g.dataset.go);
  if (a) statusDialog(byId(a.dataset.al)); };

/* ---------- forklifts page ---------- */
function renderLifts() {
  $("liftSub").textContent = tr(`${LIFTS.filter((l) => l.status !== "charging").length} من 3 تعمل الآن في مركز الرياض`, `${LIFTS.filter((l) => l.status !== "charging").length} of 3 at work in Riyadh Hub`);
  $("chargeAll").innerHTML = I.plug + tr("شحن ما دون 30%", "Charge all under 30%");
  $("liftCards").innerHTML = LIFTS.map((l) => { const [c, s] = lSt(l); return `<div class="card tile"><div class="hd"><span class="avatar" style="width:40px;height:40px;background:var(--orange-soft);color:var(--orange);border-radius:11px">${I.lift}</span>
    <div><b class="num">${l.id}</b><small>${esc(l.operator)} · ${l.model}</small></div><span class="chip ${c}">${s}</span></div>
    <p class="muted" style="font-size:12.5px;margin-top:10px">${esc(l.task[ar() ? 0 : 1])}</p>
    <div class="prog" style="display:flex;align-items:center;gap:10px;margin-top:8px"><div class="bar" style="flex:1"><i style="width:${l.battery}%;background:${l.battery < 25 ? "var(--red)" : "var(--green)"}"></i></div><span class="num" style="font-size:12px">${l.battery}%</span></div>
    <div class="mx"><div><span>${tr("الحركات", "Moves")}</span><b>${l.moves}</b></div><div><span>${tr("السرعة", "Speed")}</span><b>${l.speed}</b></div><div><span>${tr("الشاحن", "Charger")}</span><b>${l.charger}</b></div></div>
    <div class="acts"><button class="btn btn-soft btn-sm" data-go="${l.id}">${I.pin}${RW.t("locate")}</button><button class="btn btn-soft btn-sm" data-ch="${l.id}">${I.plug}${tr("للشحن", "Charge")}</button></div></div>`; }).join("");
}
$("liftCards").onclick = (e) => { const g = e.target.closest("[data-go]"), c = e.target.closest("[data-ch]"); if (g) go(g.dataset.go); if (c) { selected = c.dataset.ch; detOpen = true; $("det").querySelector?.('[data-a="charge"]'); show("ov"); renderPanels(); $("det").querySelector('[data-a="charge"]')?.click(); } };
$("chargeAll").onclick = () => { const low = LIFTS.filter((l) => l.battery < 30 && l.status !== "charging"); if (!low.length) return RW.toast(tr("كل الرافعات فوق 30%", "All forklifts are above 30%"), "ok");
  approve({ ticket_id: "TRK-0000", alert: { channel: "floor", severity: "low", message: `شحن: ${low.map((l) => l.id).join("، ")}` } }, tr("إرسال الرافعات منخفضة البطارية للشحن؟", "Send low-battery forklifts to charge?"))
    .then((ok) => { if (ok) { low.forEach((l) => (l.status = "charging")); renderLifts(); } }); };

/* ---------- team page ---------- */
function renderTeam() {
  const hr = new Date().getHours() + new Date().getMinutes() / 60;
  const drivers = V.filter(inYard).map((v) => ({ name: v.driver, role: [`سائق · ${v.ticket}`, `Driver · ${v.ticket}`], shift: [5, 17], metric: v.pallets[0], unit: "p", grp: "drivers", ticket: v.ticket, week: [0, 0, 0, 0, 0, 0, 0] }));
  const all = [...STAFF, ...drivers], on = (p) => p.grp === "drivers" || (hr >= p.shift[0] && hr < p.shift[1]) || (hr + 24 >= p.shift[0] && hr + 24 < p.shift[1]);
  $("teamSub").textContent = tr(`${all.filter(on).length} من ${all.length} على رأس العمل في مركز الرياض`, `${all.filter(on).length} of ${all.length} on shift at Riyadh Hub`);
  const F = [["all", tr("الكل", "Everyone")], ["drivers", tr("السائقون", "Drivers")], ["floor", tr("الساحة والبوابة", "Floor & gate")]];
  $("tSeg").innerHTML = F.map(([k, n]) => `<button data-f="${k}" class="${teamFilter === k ? "on" : ""}">${n}</button>`).join("");
  const days = ar() ? ["ح", "ن", "ث", "ر", "خ", "ج", "س"] : ["S", "M", "T", "W", "T", "F", "S"], today = new Date().getDay(), brk = RW.LS.get("rw_breaks", {});
  $("teamCards").innerHTML = all.filter((p) => teamFilter === "all" || (teamFilter === "drivers" ? p.grp === "drivers" : p.grp !== "drivers")).map((p) => {
    const span = p.shift[1] - p.shift[0], h2 = hr < p.shift[0] && p.shift[1] > 24 ? hr + 24 : hr, prog = Math.max(0, Math.min(1, (h2 - p.shift[0]) / span)), isOn = on(p) && !brk[p.name], mx = Math.max(...p.week, 1);
    const pad = (h) => String(h % 24).padStart(2, "0") + ":00";
    return `<div class="card tile"><div class="hd"><span class="avatar" style="width:40px;height:40px">${RW.face(p.name, { size: 40, hat: p.grp === "gate" ? "#F5C04A" : p.grp === "drivers" ? "#FFFFFF" : "#F0862B" })}</span>
      <div><b>${esc(p.name)}</b><small>${esc(p.role[ar() ? 0 : 1])}</small></div><span class="chip ${brk[p.name] ? "c-amber" : isOn ? "c-green" : ""}">${brk[p.name] ? tr("استراحة", "On break") : isOn ? tr("على رأس العمل", "On shift") : tr("خارج الدوام", "Off shift")}</span></div>
      <div class="shift"><span>${pad(p.shift[0])}</span><div class="bar"><i style="width:${prog * 100}%"></i></div><span>${pad(p.shift[1])}</span></div>
      <div class="big"><div><b>${p.metric}</b><small>${p.unit === "p" ? tr("طبلية اليوم", "pallets today") : tr("ساعة خلال 7 أيام", "hours in 7 days")}</small></div>
        <div><div class="wk">${p.week.map((w, i) => `<i class="${i === today ? "today" : ""}" style="height:${Math.max(3, (w / mx) * 28)}px"></i>`).join("")}</div><div class="wkl">${days.map((d) => `<span>${d}</span>`).join("")}</div></div></div>
      <div class="acts" style="${p.lift || p.ticket ? "" : "grid-template-columns:1fr"}"><button class="btn btn-soft btn-sm" data-br="${esc(p.name)}">${I.pause}${brk[p.name] ? tr("إنهاء الاستراحة", "End break") : tr("منح استراحة", "Give a break")}</button>
        ${p.lift || p.ticket ? `<button class="btn btn-soft btn-sm" data-go="${p.lift || p.ticket}">${p.lift ? I.lift : I.truck}${p.lift || p.ticket}</button>` : ""}</div></div>`; }).join("");
  $("lb").innerHTML = STAFF.filter((p) => p.unit === "p").sort((a, b) => b.metric - a.metric).map((p, i, a) => `<div class="lb"><span class="n">${i + 1}</span><span class="avatar" style="width:28px;height:28px">${RW.face(p.name, { size: 28 })}</span>
    <span style="flex:1">${esc(p.name)}</span><div class="bar"><i style="width:${(p.metric / a[0].metric) * 100}%"></i></div><b class="num">${p.metric}</b></div>`).join("");
}
$("tSeg").onclick = (e) => { const b = e.target.closest("[data-f]"); if (b) { teamFilter = b.dataset.f; renderTeam(); } };
$("teamCards").onclick = (e) => { const g = e.target.closest("[data-go]"), b = e.target.closest("[data-br]"); if (g) go(g.dataset.go);
  if (b) { const brk = RW.LS.get("rw_breaks", {}), n = b.dataset.br; brk[n] ? delete brk[n] : (brk[n] = Date.now()); RW.LS.set("rw_breaks", brk); renderTeam(); RW.toast(brk[n] ? tr(`بدأت استراحة ${n}`, `${n} is on break`) : tr(`عاد ${n} للعمل`, `${n} is back`), "ok"); } };

/* ---------- assistant (n8n) ---------- */
const ai = $("ai"); let aiLive = null;
function openAI(id) { if (id && !isLift(id)) { selected = id; trackT = id; renderPanels(); } fillTk(); ai.classList.add("open"); setTimeout(() => $("aiQ").focus(), 300); if (!$("msgs").children.length) bubble("a", tr("أهلاً، أنا مساعد رواحل. اختر الشحنة واسألني عن موقعها أو سبب التأخير أو موعد الوصول. ما أرسل ولا أحفظ شيئاً قبل موافقتك.", "Hi, I'm the Rawahil assistant. Pick a shipment and ask about its location, delays or ETA. I never send or save anything without your approval.")); }
$("railAi").onclick = () => openAI(); $("aiX").onclick = () => ai.classList.remove("open");
const fillTk = () => ($("aiTk").innerHTML = V.map((v) => `<option value="${v.ticket}" ${v.ticket === (isLift(selected) ? trackT : selected) ? "selected" : ""}>${v.ticket} · ${esc(v.plate)} · ${RW.t(v.status)}</option>`).join(""));
const aiMode = () => ($("aiMode").textContent = aiLive === false ? tr("n8n لا يرد — ردود تقديرية من البيانات المحلية", "n8n unreachable — local estimates") : tr("متصل بـ n8n · AI Agent", "Connected to n8n · AI Agent"));
const QP = () => [tr("أين الشاحنة الآن؟", "Where is the truck now?"), tr("لماذا تأخرت؟", "Why is it late?"), tr("متى تصل؟", "When will it arrive?"), tr("جهّز تنبيهاً للسائق", "Draft an alert for the driver")];
const renderQP = () => { $("qp").innerHTML = QP().map((t) => `<button type="button">${t}</button>`).join(""); $("aiQ").placeholder = tr("اكتب سؤالك عن الشحنة…", "Ask about this shipment…"); };
$("qp").onclick = (e) => { const b = e.target.closest("button"); if (b) ask(b.textContent); };
$("aiF").onsubmit = (e) => { e.preventDefault(); const t = $("aiQ").value.trim(); if (t) { ask(t); $("aiQ").value = ""; } };
function bubble(cls, html) { const d = document.createElement("div"); d.className = "msg " + cls; d.innerHTML = html; $("msgs").appendChild(d); $("msgs").scrollTop = 1e9; return d; }
async function ask(query) {
  const v = byId($("aiTk").value) || V[0]; bubble("u", esc(query)); const wait = bubble("a typing", "<span></span><span></span><span></span>");
  const r = await RW.n8n("ai_query", { ticket_id: v.ticket, query, context: snapshot(v), lang: RW.lang() }, { timeout: 30000 });
  let out = r.ok && r.data && r.data.answer ? r.data : null; aiLive = !!out; aiMode();
  if (!out) { await new Promise((s) => setTimeout(s, 400)); out = local(query, v); }
  wait.remove(); answer(out, v, aiLive ? "" : tr("تقدير محلي — n8n لم يرد", "Local estimate — n8n did not respond"));
}
function local(s, v) {
  s = s.toLowerCase(); const e = eta(v), risk = v.customs === "held" || v.status === "delayed" ? "high" : v.customs === "pending" ? "medium" : "low", acts = [{ type: "locate", label: RW.t("locate") }];
  const long = (v.stops || []).slice().sort((a, b) => b.min - a.min)[0]; let a;
  if (/تأخ|ليش|لماذا|late|delay|why/.test(s)) { a = risk === "low" ? tr(`لا يوجد تأخير على ${v.ticket}. ${statusLine(v)}.`, `No delay on ${v.ticket}. ${statusLine(v)}.`)
      : tr(`سبب التأخير: ${RW.t(v.customs)}${long ? ` — أطول توقف ${long.min} دقيقة في ${long.ar}` : ""}. الأفضل التواصل مع المخلّص لإكمال مستندات ${v.shipment}.`, `Cause: ${RW.t(v.customs)}${long ? ` — longest stop ${long.min} min at ${long.en}` : ""}. Contact the broker to complete ${v.shipment}.`);
    if (risk !== "low") acts.push({ type: "send_alert", label: tr("إشعار المخلّص", "Notify broker") }); }
  else if (/متى|وصول|تصل|eta|arriv|when/.test(s)) a = e == null ? tr(`${v.ticket} في الموقع الآن (${statusLine(v)}). موعد الخروج المتوقع ${clock(95)}.`, `${v.ticket} is on site (${statusLine(v)}). Expected out at ${clock(95)}.`)
      : tr(`الوصول المتوقع إلى ${RW.cityShort(v.to)} الساعة ${clock(e)} تقريباً (بعد ${fmtMin(e)})، والمتبقي ${kmLeft(v)} كم.`, `Expected at ${RW.cityShort(v.to)} around ${clock(e)} (${fmtMin(e)}), ${kmLeft(v)} km left.`);
  else if (/تنبيه|ارسل|أرسل|جهز|جهّز|alert|draft|send/.test(s)) { a = tr(`جهّزت رسالة للسائق ${v.driver}: «يرجى تأكيد موقعك الحالي والوقت المتوقع للوصول — مركز الرياض». لن تُرسل قبل موافقتك.`, `Draft for ${v.driver}: "Please confirm your location and ETA — Riyadh Hub." It won't be sent until you approve.`); acts.push({ type: "send_alert", label: tr("مراجعة وإرسال", "Review & send") }); }
  else { const p = pos(v); a = tr(`${v.ticket} (${v.plate}) — ${statusLine(v)}. آخر موقع ${p.lat.toFixed(3)}, ${p.lng.toFixed(3)} بسرعة ${v.speed} كم/س، آخر إشارة ${RW.ago(v.gpsTs || v.lastPing)}.`, `${v.ticket} (${v.plate}) — ${statusLine(v)}. Last fix ${p.lat.toFixed(3)}, ${p.lng.toFixed(3)} at ${v.speed} km/h, ${RW.ago(v.gpsTs || v.lastPing)}.`); }
  acts.push({ type: "save_note", label: tr("حفظ كملاحظة", "Save as note") });
  return { ticket_id: v.ticket, answer: a, risk_level: risk, eta_minutes: e, recommended_actions: acts };
}
function answer(o, v, note) {
  const rc = { low: "c-green", medium: "c-amber", high: "c-red" }[o.risk_level] || "", rl = { low: tr("منخفضة", "low"), medium: tr("متوسطة", "medium"), high: tr("عالية", "high") }[o.risk_level] || o.risk_level;
  const d = bubble("a", `${note ? `<div class="dim" style="font-size:11px;margin-bottom:6px">${note}</div>` : ""}<div class="ans"></div>
    <div class="meta"><span class="chip num">${esc(o.ticket_id)}</span><span class="chip ${rc}">${tr("المخاطر", "Risk")}: ${rl}</span>${o.eta_minutes != null ? `<span class="chip c-blue">ETA ${fmtMin(o.eta_minutes)}</span>` : ""}</div>
    <div class="acts">${(o.recommended_actions || []).filter((x) => x.type !== "none").map((x, i) => `<button class="btn btn-sm ${x.type === "send_alert" ? "btn-orange" : "btn-ghost"}" data-i="${i}">${x.type === "locate" ? I.target : x.type === "send_alert" ? I.bell : I.doc}${esc(x.label)}</button>`).join("")}</div>`);
  d.querySelector(".ans").textContent = o.answer;
  d.querySelector(".acts").onclick = async (e) => { const b = e.target.closest("[data-i]"); if (!b) return; const x = o.recommended_actions[+b.dataset.i];
    if (x.type === "locate") { go(v.ticket); if (innerWidth < 980) ai.classList.remove("open"); }
    if (x.type === "send_alert") sendAlert(v, o.answer, /broker|مخل/i.test(x.label) ? "customs_broker" : "driver");
    if (x.type === "save_note") { const n = { ticket_id: v.ticket, note: o.answer, by: me?.name, at: new Date().toISOString() };
      if (await RW.modal({ title: tr("حفظ في سجل الشحنة؟", "Save to shipment log?"), json: n, okText: RW.t("save") })) { const l = RW.LS.get("rw_notes", []); l.unshift(n); RW.LS.set("rw_notes", l.slice(0, 100)); RW.toast(RW.t("saved"), "ok"); } } };
}

/* ---------- GPS ingest (see docs/gps-api.md) ---------- */
window.RawahilGPS = { ingest(p) {
  const v = V.find((x) => x.ticket === p?.ticket_id); if (!v || typeof p.lat !== "number" || typeof p.lng !== "number") return { ok: false };
  v.gps = { lat: p.lat, lng: p.lng }; v.gpsTs = v.lastPing = p.ts ? Date.parse(p.ts) : Date.now();
  if (typeof p.speed_kmh === "number") { v.speed = Math.round(p.speed_kmh); v.history = [...(v.history || []).slice(-13), v.speed]; }
  [["fuel_pct", "fuel"], ["temp_c", "temp"], ["signal", "signal"], ["status", "status"]].forEach(([a, b]) => p[a] != null && (v[b] = p[a]));
  const A = RW.CITIES[v.from], B = RW.CITIES[v.to]; v.progress = Math.min(1, Math.max(0, 1 - hav(v.gps, B) / hav(A, B))); return { ok: true };
} };
async function refresh() {
  const fresh = await RW.Store.load(); if (!fresh) return;
  V.splice(0, V.length, ...fresh); sceneData(); renderPanels(); fillTk();
  const cur = document.querySelector(".view:not(.hidden)")?.dataset.view; if (cur && cur !== "ov") show(cur);
}
setInterval(refresh, 20000);
setInterval(() => {
  LIFTS.forEach((l) => { if (l.status === "charging") l.battery = Math.min(100, l.battery + 1); else if (l.status !== "paused" && Math.random() < .25) { l.battery = Math.max(5, l.battery - 1); if (Math.random() < .3) l.moves++; } });
  renderTop(); renderDet(); renderDocks();
}, 4000);

/* ---------- boot ---------- */
function rerender() {
  RW.applyLang(); [...$("rail").querySelectorAll("button")].forEach((b) => { const k = b.dataset.v; b.dataset.tip = k ? tips[k][ar() ? 0 : 1] : b.id === "railAi" ? tr("مساعد رواحل", "Assistant") : tr("تسجيل شاحنة", "Register truck"); });
  renderQP(); aiMode(); fillTk(); renderPanels();
  const v = document.querySelector(".view:not(.hidden)")?.dataset.view; if (v && v !== "ov") show(v);
}
document.addEventListener("rw:lang", rerender); rerender();
const f = new URLSearchParams(location.search).get("focus"); if (f && byId(f)) setTimeout(() => go(f), 600);
RW.Outbox.flush();
