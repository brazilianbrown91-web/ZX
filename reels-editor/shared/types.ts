// نموذج بيانات المشروع — يُحفظ كما هو في workspace/project.json

export interface Word {
  id: string;
  w: string; // الكلمة
  start: number; // ثواني
  end: number;
}

export interface Transcript {
  language: string;
  words: Omit<Word, "id">[];
}

export type OverlayType = "list" | "compare" | "bigNumber" | "cost" | "convert";

export interface OverlayItem {
  icon: string; // إيموجي
  label: string;
  at: number; // ثانية ظهور العنصر (مطلقة على زمن الفيديو)
  value?: string; // رقم/سعر اختياري
}

export interface Overlay {
  id: string;
  type: OverlayType;
  start: number;
  end: number;
  title?: string;
  items: OverlayItem[];
}

export interface Phrase {
  id: string;
  start: number;
  end: number;
  text: string;
  highlight: string; // الكلمة المظللة بالأصفر (جزء من text)
}

export interface CaptionStyle {
  fontFamily: string;
  fontSize: number; // px على إطار 1080x1920
  fontWeight: number;
  color: string;
  activeColor: string;
  strokeColor: string;
  strokeWidth: number;
  shadow: number; // قوة الظل 0..1
  yPercent: number; // موضع رأسي داخل منطقة الفيديو (50 = الوسط)
  popScale: number; // حجم نبضة pop
  uppercase?: boolean;
}

export interface Theme {
  name: string;
  accent: string; // اللون الأساسي (أيقونات، أرقام، تمييز)
  bgFrom: string; // تدرج خلفية الرسومات
  bgTo: string;
  text: string;
  cardBg: string;
  highlight: string; // لون تظليل كلمة العبارة
}

export interface LayoutStyle {
  splitRatio: number; // نسبة ارتفاع الفيديو في الوضع المنقسم (0.4..0.7)
  phraseBlur: number; // px
  phraseFontSize: number;
  graphicFontFamily: string;
}

export interface AudioSettings {
  volume: number; // 0..2
  muted: boolean;
}

export interface Project {
  version: 1;
  video: { src: string; duration: number; width: number; height: number };
  language: string;
  captionsEnabled: boolean;
  words: Word[];
  overlays: Overlay[];
  phrases: Phrase[];
  captionStyle: CaptionStyle;
  theme: Theme;
  layout: LayoutStyle;
  audio: AudioSettings;
  fps: number;
  updatedAt?: string;
}

export type TrackKind = "word" | "overlay" | "phrase";
export interface Selection {
  kind: TrackKind;
  id: string;
}

export const OVERLAY_LABELS: Record<OverlayType, string> = {
  list: "قائمة",
  compare: "مقارنة / فرق",
  bigNumber: "رقم كبير",
  cost: "تكاليف",
  convert: "تحويل (من ← إلى)",
};

export const THEMES: Record<string, Theme> = {
  gold: {
    name: "ذهبي",
    accent: "#f5c542",
    bgFrom: "#2a1f05",
    bgTo: "#0d0a02",
    text: "#fff8e6",
    cardBg: "rgba(245,197,66,0.12)",
    highlight: "#ffd60a",
  },
  turquoise: {
    name: "تركوازي",
    accent: "#2ee6d0",
    bgFrom: "#053b3a",
    bgTo: "#021616",
    text: "#eafffb",
    cardBg: "rgba(46,230,208,0.12)",
    highlight: "#ffe14d",
  },
  black: {
    name: "أسود",
    accent: "#ffffff",
    bgFrom: "#1c1c1f",
    bgTo: "#000000",
    text: "#ffffff",
    cardBg: "rgba(255,255,255,0.08)",
    highlight: "#ffe600",
  },
};

export const FONTS = [
  { id: "Cairo", label: "القاهرة (Cairo)" },
  { id: "Tajawal", label: "تجوال (Tajawal)" },
  { id: "Almarai", label: "المراعي (Almarai)" },
  { id: "Noto Kufi Arabic", label: "نوتو كوفي" },
];

export function defaultProject(): Project {
  return {
    version: 1,
    video: { src: "reel.mp4", duration: 0, width: 1080, height: 1920 },
    language: "ar",
    captionsEnabled: true,
    words: [],
    overlays: [],
    phrases: [],
    captionStyle: {
      fontFamily: "Cairo",
      fontSize: 96,
      fontWeight: 900,
      color: "#ffffff",
      activeColor: "#ffffff",
      strokeColor: "#000000",
      strokeWidth: 0,
      shadow: 0.85,
      yPercent: 50,
      popScale: 1.25,
    },
    theme: { ...THEMES.gold },
    layout: {
      splitRatio: 0.55,
      phraseBlur: 22,
      phraseFontSize: 110,
      graphicFontFamily: "Cairo",
    },
    audio: { volume: 1, muted: false },
    fps: 30,
  };
}

let counter = 0;
export function uid(prefix = "id"): string {
  counter = (counter + 1) % 1e6;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** يملأ الحقول الناقصة (مشاريع قديمة / ملفات JSON مكتوبة يدوياً) */
export function normalizeProject(raw: Partial<Project> | null | undefined): Project {
  const d = defaultProject();
  const p = { ...d, ...(raw ?? {}) } as Project;
  p.video = { ...d.video, ...(raw?.video ?? {}) };
  p.captionStyle = { ...d.captionStyle, ...(raw?.captionStyle ?? {}) };
  p.theme = { ...d.theme, ...(raw?.theme ?? {}) };
  p.layout = { ...d.layout, ...(raw?.layout ?? {}) };
  p.audio = { ...d.audio, ...(raw?.audio ?? {}) };
  p.words = (p.words ?? []).map((w) => ({ ...w, id: w.id ?? uid("w") }));
  p.overlays = (p.overlays ?? []).map((o) => normalizeOverlay(o));
  p.phrases = (p.phrases ?? []).map((ph) => ({ ...ph, id: ph.id ?? uid("ph"), highlight: ph.highlight ?? "" }));
  return p;
}

export function normalizeOverlay(o: Partial<Overlay>): Overlay {
  const start = Number(o.start ?? 0);
  const end = Math.max(Number(o.end ?? start + 3), start + 0.2);
  return {
    id: o.id ?? uid("ov"),
    type: (o.type ?? "list") as OverlayType,
    start,
    end,
    title: o.title ?? "",
    items: (o.items ?? []).map((it) => ({
      icon: it.icon ?? "✨",
      label: it.label ?? "",
      at: Number.isFinite(Number(it.at)) ? Number(it.at) : start,
      ...(it.value ? { value: String(it.value) } : {}),
    })),
  };
}
