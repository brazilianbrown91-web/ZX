// كل الأنيميشن دوال نقية في الزمن t — نفس النتيجة في المعاينة وفي التصدير إطاراً بإطار

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const easeOutCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
export const easeInOut = (x: number) => {
  const k = clamp01(x);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};
export const easeOutBack = (x: number, s = 1.70158) => {
  const k = clamp01(x) - 1;
  return 1 + (s + 1) * k * k * k + s * k * k;
};

/** تقدم الدخول/الخروج لعنصر بين start و end (0 → 1 → 0) */
export function presence(t: number, start: number, end: number, fadeIn = 0.35, fadeOut = 0.3): number {
  if (t < start || t > end) return 0;
  const a = clamp01((t - start) / fadeIn);
  const b = clamp01((end - t) / fadeOut);
  return Math.min(a, b);
}

/** نبضة pop: تكبر بسرعة إلى peak ثم تستقر على 1 */
export function popScale(dt: number, peak: number): number {
  if (dt < 0) return 0;
  const up = 0.09;
  const settle = 0.16;
  if (dt < up) return lerp(0.55, peak, easeOutCubic(dt / up));
  if (dt < up + settle) return lerp(peak, 1, easeInOut((dt - up) / settle));
  return 1;
}

/** ظهور عنصر برسمة: scale بارتداد + شفافية */
export function itemIn(t: number, at: number, dur = 0.45) {
  const k = clamp01((t - at) / dur);
  return { k, scale: k <= 0 ? 0.4 : lerp(0.4, 1, easeOutBack(k, 2.2)), opacity: clamp01(k * 2.5) };
}

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export function toLatinDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/٫/g, ".").replace(/٬/g, ",");
}

/** يفكّ رقماً من نص مثل "1,200 ريال" أو "٧٣٪" → {num, prefix, suffix, decimals} */
export function parseNumber(s: string) {
  const latin = toLatinDigits(s);
  const m = latin.match(/-?\d[\d,]*(\.\d+)?/);
  if (!m || m.index === undefined) return null;
  const num = Number(m[0].replace(/,/g, ""));
  if (!Number.isFinite(num)) return null;
  return {
    num,
    prefix: s.slice(0, m.index),
    suffix: latin.slice(m.index + m[0].length),
    decimals: m[1] ? m[1].length - 1 : 0,
    grouped: m[0].includes(","),
  };
}

export function formatNumber(n: number, decimals: number, grouped: boolean) {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: grouped || Math.abs(n) >= 10000,
  });
}

export function fmtTime(t: number, withMs = true): string {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return withMs
    ? `${String(m).padStart(2, "0")}:${sec.toFixed(2).padStart(5, "0")}`
    : `${String(m).padStart(2, "0")}:${String(Math.floor(sec)).padStart(2, "0")}`;
}
