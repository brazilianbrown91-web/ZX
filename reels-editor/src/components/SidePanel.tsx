import { useState, type ReactNode } from "react";
import {
  FONTS, OVERLAY_LABELS, THEMES, uid,
  type CaptionStyle, type Overlay, type OverlayItem, type OverlayType, type Phrase, type Project, type Selection,
} from "../../shared/types";
import { clock } from "../lib/clock";

type Tab = "element" | "text" | "look" | "audio" | "presets";
const TABS: { id: Tab; label: string }[] = [
  { id: "element", label: "العنصر" },
  { id: "text", label: "الكتابة" },
  { id: "look", label: "الشكل" },
  { id: "audio", label: "الصوت" },
  { id: "presets", label: "سابقات" },
];

const EMOJIS = ["✅", "❌", "💡", "🔥", "⭐", "💰", "📈", "📉", "⏱️", "📱", "💻", "🎯", "🧠", "❤️", "⚡", "🛒", "🏠", "🚗", "✈️", "📚", "☕", "🍔", "💪", "🎁", "🔑", "🛠️", "📦", "🧾", "💳", "🌙"];

interface Props {
  project: Project;
  selection: Selection | null;
  update: (fn: (p: Project) => Project, history?: boolean) => void;
  onSelect: (s: Selection | null) => void;
  onSeek: (t: number) => void;
  onAdd: (kind: "overlay" | "phrase", at: number, type?: OverlayType) => void;
}

export function SidePanel(props: Props) {
  const [tab, setTab] = useState<Tab>("element");
  return (
    <aside className="side">
      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={`tab ${tab === t.id ? "active" : ""}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      <div className="side-body">
        {tab === "element" && <ElementTab {...props} />}
        {tab === "text" && <TextTab {...props} />}
        {tab === "look" && <LookTab {...props} />}
        {tab === "audio" && <AudioTab {...props} />}
        {tab === "presets" && <PresetsTab {...props} />}
      </div>
    </aside>
  );
}

// ---------- عناصر واجهة صغيرة ----------
function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

function Num({ value, onChange, step = 0.01, min, max }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number }) {
  return (
    <input
      type="number"
      dir="ltr"
      value={Number.isFinite(value) ? +value.toFixed(3) : 0}
      step={step}
      min={min}
      max={max}
      onChange={(e) => e.target.value !== "" && onChange(+e.target.value)}
    />
  );
}

function Slider({ value, onChange, min, max, step = 1, suffix = "" }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; suffix?: string }) {
  return (
    <div className="slider">
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
      <span className="slider-val" dir="ltr">{+value.toFixed(2)}{suffix}</span>
    </div>
  );
}

function Color({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff";
  return (
    <div className="color">
      <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} />
      <input type="text" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** حقلا البداية والنهاية مع أزرار "من المؤشر" */
function TimeRange({ start, end, onChange, onSeek }: { start: number; end: number; onChange: (s: number, e: number) => void; onSeek: (t: number) => void }) {
  return (
    <div className="time-range">
      <Field label="البداية (ث)">
        <div className="row">
          <Num value={start} onChange={(v) => onChange(Math.max(0, Math.min(v, end - 0.05)), end)} />
          <button className="mini" title="من المؤشر" onClick={() => onChange(Math.min(clock.get(), end - 0.05), end)}>⌖</button>
          <button className="mini" title="اذهب" onClick={() => onSeek(start)}>↩</button>
        </div>
      </Field>
      <Field label="النهاية (ث)">
        <div className="row">
          <Num value={end} onChange={(v) => onChange(start, Math.max(v, start + 0.05))} />
          <button className="mini" title="من المؤشر" onClick={() => onChange(start, Math.max(clock.get(), start + 0.05))}>⌖</button>
          <button className="mini" title="اذهب" onClick={() => onSeek(end - 0.01)}>↩</button>
        </div>
      </Field>
      <div className="muted small">المدة: {(end - start).toFixed(2)} ث</div>
    </div>
  );
}

// ---------- تبويب العنصر ----------
function ElementTab({ project, selection, update, onSelect, onSeek, onAdd }: Props) {
  if (!selection) {
    return (
      <div className="stack">
        <p className="muted">اختر عنصراً من التايم لاين لتعديله، أو أضف عنصراً جديداً عند المؤشر:</p>
        <div className="add-grid">
          {(Object.keys(OVERLAY_LABELS) as OverlayType[]).map((t) => (
            <button key={t} className="btn" onClick={() => onAdd("overlay", clock.get(), t)}>
              ＋ {OVERLAY_LABELS[t]}
            </button>
          ))}
          <button className="btn" onClick={() => onAdd("phrase", clock.get())}>＋ عبارة</button>
        </div>
        <Stats project={project} />
      </div>
    );
  }

  if (selection.kind === "word") {
    const w = project.words.find((x) => x.id === selection.id);
    if (!w) return null;
    const set = (patch: Partial<typeof w>) =>
      update((p) => ({ ...p, words: p.words.map((x) => (x.id === w.id ? { ...x, ...patch } : x)) }));
    const idx = project.words.indexOf(w);
    return (
      <div className="stack">
        <h3>كلمة ترجمة <span className="muted small">#{idx + 1}</span></h3>
        <Field label="النص">
          <input type="text" value={w.w} onChange={(e) => set({ w: e.target.value })} />
        </Field>
        <TimeRange start={w.start} end={w.end} onSeek={onSeek} onChange={(start, end) => set({ start, end })} />
        <div className="row">
          <button className="btn" disabled={idx <= 0} onClick={() => onSelect({ kind: "word", id: project.words[idx - 1].id })}>→ السابقة</button>
          <button className="btn" disabled={idx >= project.words.length - 1} onClick={() => onSelect({ kind: "word", id: project.words[idx + 1].id })}>التالية ←</button>
        </div>
        <div className="row">
          <button
            className="btn"
            title="قسم الكلمة عند المسافة الأولى"
            disabled={!w.w.includes(" ")}
            onClick={() => {
              const [a, ...rest] = w.w.split(" ");
              const mid = (w.start + w.end) / 2;
              const nw = { id: uid("w"), w: rest.join(" "), start: mid, end: w.end };
              update((p) => {
                const words = p.words.flatMap((x) => (x.id === w.id ? [{ ...x, w: a, end: mid }, nw] : [x]));
                return { ...p, words };
              });
            }}
          >
            ✂ قسمة
          </button>
          <button
            className="btn"
            title="ادمج مع الكلمة التالية"
            disabled={idx >= project.words.length - 1}
            onClick={() => {
              const nx = project.words[idx + 1];
              update((p) => ({
                ...p,
                words: p.words.filter((x) => x.id !== nx.id).map((x) => (x.id === w.id ? { ...x, w: `${x.w} ${nx.w}`, end: nx.end } : x)),
              }));
            }}
          >
            ⊕ دمج مع التالية
          </button>
          <button className="btn danger" onClick={() => { update((p) => ({ ...p, words: p.words.filter((x) => x.id !== w.id) })); onSelect(null); }}>
            حذف
          </button>
        </div>
      </div>
    );
  }

  if (selection.kind === "overlay") {
    const o = project.overlays.find((x) => x.id === selection.id);
    if (!o) return null;
    return <OverlayEditor overlay={o} update={update} onSelect={onSelect} onSeek={onSeek} />;
  }

  const ph = project.phrases.find((x) => x.id === selection.id);
  if (!ph) return null;
  return <PhraseEditor phrase={ph} update={update} onSelect={onSelect} onSeek={onSeek} />;
}

function Stats({ project }: { project: Project }) {
  return (
    <div className="stats">
      <div><b>{project.words.length}</b><span>كلمة</span></div>
      <div><b>{project.overlays.length}</b><span>رسمة</span></div>
      <div><b>{project.phrases.length}</b><span>عبارة</span></div>
    </div>
  );
}

function OverlayEditor({ overlay: o, update, onSelect, onSeek }: { overlay: Overlay; update: Props["update"]; onSelect: Props["onSelect"]; onSeek: Props["onSeek"] }) {
  const set = (patch: Partial<Overlay>) =>
    update((p) => ({ ...p, overlays: p.overlays.map((x) => (x.id === o.id ? { ...x, ...patch } : x)) }));
  const setItem = (i: number, patch: Partial<OverlayItem>) => set({ items: o.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
  const fixed = o.type === "compare" || o.type === "convert" ? 2 : o.type === "bigNumber" ? 1 : 0;
  const valueLabel: Record<OverlayType, string> = {
    list: "قيمة (اختياري)",
    compare: "قيمة/رقم (اختياري)",
    bigNumber: "وصف تحت الرقم",
    cost: "المبلغ",
    convert: "تفصيل (اختياري)",
  };
  const labelLabel = o.type === "bigNumber" ? "الرقم (مثل 73% أو 1,200)" : "الاسم";

  return (
    <div className="stack">
      <h3>رسمة</h3>
      <Field label="النوع">
        <select value={o.type} onChange={(e) => set({ type: e.target.value as OverlayType })}>
          {(Object.keys(OVERLAY_LABELS) as OverlayType[]).map((t) => (
            <option key={t} value={t}>{OVERLAY_LABELS[t]}</option>
          ))}
        </select>
      </Field>
      <Field label="العنوان">
        <input type="text" value={o.title ?? ""} placeholder="(اختياري)" onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <TimeRange
        start={o.start}
        end={o.end}
        onSeek={onSeek}
        onChange={(start, end) => {
          // تحريك البداية يُبقي العناصر داخل المدى
          set({ start, end, items: o.items.map((it) => ({ ...it, at: Math.min(Math.max(it.at, start), end - 0.1) })) });
        }}
      />

      <div className="items-head">
        <span>العناصر {fixed ? <span className="muted small">(يستخدم أول {fixed})</span> : null}</span>
        <button
          className="mini"
          onClick={() => {
            const at = Math.min(Math.max(clock.get(), o.start), o.end - 0.1);
            set({ items: [...o.items, { icon: "✨", label: "عنصر", at }] });
          }}
        >
          ＋ عنصر
        </button>
      </div>
      {o.items.map((it, i) => (
        <div key={i} className={`item-card ${fixed && i >= fixed ? "unused" : ""}`}>
          <div className="row">
            <EmojiInput value={it.icon} onChange={(icon) => setItem(i, { icon })} />
            <input type="text" value={it.label} placeholder={labelLabel} onChange={(e) => setItem(i, { label: e.target.value })} />
          </div>
          <div className="row">
            <input type="text" value={it.value ?? ""} placeholder={valueLabel[o.type]} onChange={(e) => setItem(i, { value: e.target.value })} />
          </div>
          <div className="row">
            <span className="muted small">يظهر عند</span>
            <Num value={it.at} onChange={(v) => setItem(i, { at: Math.min(Math.max(v, o.start), o.end) })} />
            <button className="mini" title="من المؤشر" onClick={() => setItem(i, { at: Math.min(Math.max(clock.get(), o.start), o.end) })}>⌖</button>
            <button className="mini" title="اذهب" onClick={() => onSeek(it.at)}>↩</button>
            <span className="spacer" />
            <button className="mini" disabled={i === 0} onClick={() => { const items = [...o.items]; [items[i - 1], items[i]] = [items[i], items[i - 1]]; set({ items }); }}>▲</button>
            <button className="mini danger" onClick={() => set({ items: o.items.filter((_, j) => j !== i) })}>✕</button>
          </div>
        </div>
      ))}
      <button
        className="btn"
        title="وزّع أوقات الظهور بالتساوي على مدة الرسمة"
        onClick={() => {
          const n = o.items.length;
          const span = (o.end - o.start) * 0.7;
          set({ items: o.items.map((it, i) => ({ ...it, at: +(o.start + 0.25 + (n > 1 ? (span * i) / (n - 1) : 0)).toFixed(2) })) });
        }}
      >
        توزيع التوقيت بالتساوي
      </button>
      <button className="btn danger" onClick={() => { update((p) => ({ ...p, overlays: p.overlays.filter((x) => x.id !== o.id) })); onSelect(null); }}>
        حذف الرسمة
      </button>
    </div>
  );
}

function EmojiInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="emoji-input">
      <button className="emoji-btn" onClick={() => setOpen(!open)}>{value || "＋"}</button>
      {open && (
        <div className="emoji-pop">
          <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder="الصق إيموجي" />
          <div className="emoji-grid">
            {EMOJIS.map((e) => (
              <button key={e} onClick={() => { onChange(e); setOpen(false); }}>{e}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function PhraseEditor({ phrase: ph, update, onSelect, onSeek }: { phrase: Phrase; update: Props["update"]; onSelect: Props["onSelect"]; onSeek: Props["onSeek"] }) {
  const set = (patch: Partial<Phrase>) =>
    update((p) => ({ ...p, phrases: p.phrases.map((x) => (x.id === ph.id ? { ...x, ...patch } : x)) }));
  const words = ph.text.split(/\s+/).filter(Boolean);
  return (
    <div className="stack">
      <h3>عبارة</h3>
      <Field label="النص">
        <textarea rows={3} value={ph.text} onChange={(e) => set({ text: e.target.value })} />
      </Field>
      <Field label="الكلمة المظللة (اضغط كلمة)">
        <div className="word-chips">
          {words.map((w, i) => (
            <button key={i} className={`chip ${w === ph.highlight ? "on hl" : ""}`} onClick={() => set({ highlight: w === ph.highlight ? "" : w })}>
              {w}
            </button>
          ))}
        </div>
      </Field>
      <TimeRange start={ph.start} end={ph.end} onSeek={onSeek} onChange={(start, end) => set({ start, end })} />
      <button className="btn danger" onClick={() => { update((p) => ({ ...p, phrases: p.phrases.filter((x) => x.id !== ph.id) })); onSelect(null); }}>
        حذف العبارة
      </button>
    </div>
  );
}

// ---------- تبويب الكتابة ----------
function TextTab({ project, update }: Props) {
  const s = project.captionStyle;
  const set = (patch: Partial<CaptionStyle>) => update((p) => ({ ...p, captionStyle: { ...p.captionStyle, ...patch } }));
  return (
    <div className="stack">
      <label className="check">
        <input type="checkbox" checked={project.captionsEnabled} onChange={(e) => update((p) => ({ ...p, captionsEnabled: e.target.checked }))} />
        إظهار الترجمة كلمة بكلمة
      </label>
      <Field label="الخط">
        <select value={s.fontFamily} onChange={(e) => set({ fontFamily: e.target.value })}>
          {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      </Field>
      <Field label="الحجم"><Slider value={s.fontSize} min={40} max={200} onChange={(v) => set({ fontSize: v })} suffix="px" /></Field>
      <Field label="السماكة"><Slider value={s.fontWeight} min={400} max={900} step={100} onChange={(v) => set({ fontWeight: v })} /></Field>
      <Field label="لون النص"><Color value={s.color} onChange={(v) => set({ color: v })} /></Field>
      <Field label="الظل"><Slider value={s.shadow} min={0} max={1} step={0.05} onChange={(v) => set({ shadow: v })} /></Field>
      <Field label="سماكة الحد"><Slider value={s.strokeWidth} min={0} max={14} onChange={(v) => set({ strokeWidth: v })} suffix="px" /></Field>
      {s.strokeWidth > 0 && <Field label="لون الحد"><Color value={s.strokeColor} onChange={(v) => set({ strokeColor: v })} /></Field>}
      <Field label="الموضع الرأسي" hint="50% = وسط منطقة الفيديو"><Slider value={s.yPercent} min={10} max={90} onChange={(v) => set({ yPercent: v })} suffix="%" /></Field>
      <Field label="قوة الـ pop"><Slider value={s.popScale} min={1} max={1.6} step={0.05} onChange={(v) => set({ popScale: v })} /></Field>
      <hr />
      <Field label="حجم خط العبارات"><Slider value={project.layout.phraseFontSize} min={60} max={180} onChange={(v) => update((p) => ({ ...p, layout: { ...p.layout, phraseFontSize: v } }))} suffix="px" /></Field>
      <Field label="خط الرسومات">
        <select value={project.layout.graphicFontFamily} onChange={(e) => update((p) => ({ ...p, layout: { ...p.layout, graphicFontFamily: e.target.value } }))}>
          {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      </Field>
    </div>
  );
}

// ---------- تبويب الشكل ----------
function LookTab({ project, update }: Props) {
  const th = project.theme;
  const setTheme = (patch: Partial<typeof th>) => update((p) => ({ ...p, theme: { ...p.theme, ...patch, name: "مخصص" } }));
  const setLayout = (patch: Partial<Project["layout"]>) => update((p) => ({ ...p, layout: { ...p.layout, ...patch } }));
  return (
    <div className="stack">
      <h3>ألوان الرسومات <span className="muted small">({th.name})</span></h3>
      <Field label="اللون الأساسي"><Color value={th.accent} onChange={(v) => setTheme({ accent: v })} /></Field>
      <Field label="الخلفية (أعلى)"><Color value={th.bgFrom} onChange={(v) => setTheme({ bgFrom: v })} /></Field>
      <Field label="الخلفية (أسفل)"><Color value={th.bgTo} onChange={(v) => setTheme({ bgTo: v })} /></Field>
      <Field label="لون النص"><Color value={th.text} onChange={(v) => setTheme({ text: v })} /></Field>
      <Field label="تظليل كلمة العبارة"><Color value={th.highlight} onChange={(v) => setTheme({ highlight: v })} /></Field>
      <hr />
      <h3>التخطيط</h3>
      <Field label="ارتفاع الفيديو عند الانقسام"><Slider value={project.layout.splitRatio} min={0.35} max={0.75} step={0.01} onChange={(v) => setLayout({ splitRatio: v })} /></Field>
      <Field label="تمويه الفيديو خلف العبارة"><Slider value={project.layout.phraseBlur} min={0} max={50} onChange={(v) => setLayout({ phraseBlur: v })} suffix="px" /></Field>
      <Field label="معدل الإطارات للتصدير">
        <select value={project.fps} onChange={(e) => update((p) => ({ ...p, fps: +e.target.value }))}>
          <option value={24}>24</option>
          <option value={25}>25</option>
          <option value={30}>30</option>
          <option value={60}>60</option>
        </select>
      </Field>
    </div>
  );
}

// ---------- تبويب الصوت ----------
function AudioTab({ project, update }: Props) {
  const a = project.audio;
  const set = (patch: Partial<typeof a>) => update((p) => ({ ...p, audio: { ...p.audio, ...patch } }));
  return (
    <div className="stack">
      <label className="check">
        <input type="checkbox" checked={a.muted} onChange={(e) => set({ muted: e.target.checked })} />
        كتم الصوت (في المعاينة والتصدير)
      </label>
      <Field label="مستوى الصوت" hint="أكثر من 100% يُطبَّق في التصدير فقط">
        <Slider value={Math.round(a.volume * 100)} min={0} max={200} step={5} onChange={(v) => set({ volume: v / 100 })} suffix="%" />
      </Field>
    </div>
  );
}

// ---------- تبويب السابقات ----------
const CAPTION_PRESETS: { name: string; style: Partial<CaptionStyle> }[] = [
  { name: "كلاسيك بظل", style: { fontFamily: "Cairo", fontWeight: 900, color: "#ffffff", strokeWidth: 0, shadow: 0.85, popScale: 1.25 } },
  { name: "حد أسود", style: { fontFamily: "Tajawal", fontWeight: 900, color: "#ffffff", strokeWidth: 8, strokeColor: "#000000", shadow: 0.4, popScale: 1.2 } },
  { name: "أصفر بارز", style: { fontFamily: "Cairo", fontWeight: 900, color: "#ffe14d", strokeWidth: 6, strokeColor: "#111111", shadow: 0.7, popScale: 1.35 } },
  { name: "هادئ", style: { fontFamily: "Almarai", fontWeight: 800, color: "#ffffff", strokeWidth: 0, shadow: 0.6, popScale: 1.08 } },
];

function PresetsTab({ project, update }: Props) {
  return (
    <div className="stack">
      <h3>ثيمات جاهزة</h3>
      <div className="presets">
        {Object.entries(THEMES).map(([key, th]) => (
          <button
            key={key}
            className={`preset ${project.theme.name === th.name ? "on" : ""}`}
            onClick={() => update((p) => ({ ...p, theme: { ...th } }))}
          >
            <div className="preset-swatch" style={{ background: `linear-gradient(160deg, ${th.bgFrom}, ${th.bgTo})` }}>
              <span style={{ color: th.accent }}>٧٣٪</span>
              <i style={{ background: th.highlight }} />
            </div>
            <span>{th.name}</span>
          </button>
        ))}
      </div>
      <h3>أنماط الترجمة</h3>
      <div className="presets">
        {CAPTION_PRESETS.map((cp) => (
          <button key={cp.name} className="preset" onClick={() => update((p) => ({ ...p, captionStyle: { ...p.captionStyle, ...cp.style } }))}>
            <div className="preset-swatch dark">
              <span
                style={{
                  fontFamily: cp.style.fontFamily,
                  fontWeight: cp.style.fontWeight,
                  color: cp.style.color,
                  WebkitTextStroke: cp.style.strokeWidth ? `${cp.style.strokeWidth / 3}px ${cp.style.strokeColor}` : undefined,
                  paintOrder: "stroke fill",
                  textShadow: `0 2px 8px rgba(0,0,0,${cp.style.shadow})`,
                }}
              >
                كلمة
              </span>
            </div>
            <span>{cp.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export const newOverlay = (type: OverlayType, at: number): Overlay => {
  const start = +at.toFixed(2);
  const end = start + 4;
  const n = type === "bigNumber" ? 1 : type === "compare" || type === "convert" ? 2 : 3;
  const defaults: Record<OverlayType, OverlayItem[]> = {
    list: [{ icon: "✅", label: "أولاً", at: 0 }, { icon: "💡", label: "ثانياً", at: 0 }, { icon: "🎯", label: "ثالثاً", at: 0 }],
    compare: [{ icon: "🅰️", label: "الأول", at: 0, value: "" }, { icon: "🅱️", label: "الثاني", at: 0, value: "" }],
    bigNumber: [{ icon: "📈", label: "73%", at: 0, value: "وصف الرقم" }],
    cost: [{ icon: "🏠", label: "إيجار", at: 0, value: "2,000 ريال" }, { icon: "🚗", label: "مواصلات", at: 0, value: "500 ريال" }, { icon: "🍔", label: "أكل", at: 0, value: "800 ريال" }],
    convert: [{ icon: "😩", label: "قبل", at: 0 }, { icon: "😎", label: "بعد", at: 0 }],
  };
  return {
    id: uid("ov"),
    type,
    start,
    end,
    title: "",
    items: defaults[type].slice(0, n).map((it, i) => ({ ...it, at: +(start + 0.3 + i * 0.8).toFixed(2) })),
  };
};
