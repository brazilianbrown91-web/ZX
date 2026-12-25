// رسّام الإطار 1080x1920 على Canvas — نفس الكود للمعاينة والتصدير (ما تشوفه = ما يُصدَّر)
import type { Overlay, OverlayItem, Phrase, Project, Theme, Word } from "../../shared/types";
import {
  clamp01, easeInOut, easeOutCubic, formatNumber, itemIn, lerp, parseNumber, popScale, presence,
} from "../lib/anim";

export const W = 1080;
export const H = 1920;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const font = (weight: number, size: number, family: string) => `${weight} ${size}px "${family}", "Cairo", sans-serif`;
const emojiFont = (size: number) => `${size}px ${EMOJI_FONT}`;

// ---------- التوقيت ----------
export const activeOverlay = (overlays: Overlay[], t: number) => overlays.find((o) => t >= o.start && t <= o.end);
export const activePhrase = (phrases: Phrase[], t: number) => phrases.find((p) => t >= p.start && t <= p.end);

/** الكلمة المعروضة حالياً؛ تبقى ظاهرة خلال الفجوات القصيرة بين الكلمات */
export function currentWord(words: Word[], t: number): Word | undefined {
  let lo = 0;
  let hi = words.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid].start <= t) {
      idx = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (idx < 0) return undefined;
  const w = words[idx];
  const next = words[idx + 1];
  const hold = next ? Math.min(next.start, w.end + 0.6) : w.end + 0.4;
  return t <= Math.max(w.end, hold) ? w : undefined;
}

// ---------- أدوات ----------
function withState(ctx: Ctx, fn: () => void) {
  ctx.save();
  try {
    fn();
  } finally {
    ctx.restore();
  }
}

function scaleAt(ctx: Ctx, x: number, y: number, s: number) {
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.translate(-x, -y);
}

function rrect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number | number[]) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** يلف النص على أسطر بعرض أقصى (RTL) */
function wrap(ctx: Ctx, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(test).width > maxW) {
      lines.push(cur);
      cur = w;
    } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

function textLines(ctx: Ctx, lines: string[], x: number, yTop: number, lineH: number) {
  lines.forEach((l, i) => ctx.fillText(l, x, yTop + lineH * (i + 0.5)));
}

function countUp(text: string, t: number, at: number, dur = 0.9): string {
  const n = parseNumber(text);
  if (!n) return text;
  const k = easeOutCubic((t - at) / dur);
  const v = n.num * k;
  return `${n.prefix}${formatNumber(n.decimals ? v : Math.round(v), n.decimals, n.grouped)}${n.suffix}`;
}

function drawCover(ctx: Ctx, src: CanvasImageSource, sw: number, sh: number, x: number, y: number, w: number, h: number) {
  if (!sw || !sh) return;
  const s = Math.max(w / sw, h / sh);
  const dw = sw * s;
  const dh = sh * s;
  ctx.drawImage(src, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

export interface FrameSource {
  image: CanvasImageSource | null;
  width: number;
  height: number;
}

// ---------- الإطار ----------
export function drawFrame(ctx: Ctx, project: Project, t: number, src: FrameSource) {
  const { layout, theme } = project;
  const ov = activeOverlay(project.overlays, t);
  const ph = activePhrase(project.phrases, t);
  const split = ov ? easeInOut(presence(t, ov.start, ov.end, 0.4, 0.35)) : 0;
  const videoH = lerp(H, H * layout.splitRatio, split);
  const phraseK = ph ? easeInOut(presence(t, ph.start, ph.end, 0.3, 0.3)) : 0;

  ctx.save();
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);

  // الفيديو (يتقلص للأعلى عند الانقسام، ويتموّه خلف العبارة)
  withState(ctx, () => {
    ctx.beginPath();
    ctx.rect(0, 0, W, videoH);
    ctx.clip();
    if (phraseK > 0.001) {
      ctx.filter = `blur(${(layout.phraseBlur * phraseK).toFixed(2)}px) brightness(${lerp(1, 0.6, phraseK)})`;
      scaleAt(ctx, W / 2, videoH / 2, lerp(1, 1.08, phraseK));
    }
    if (src.image) drawCover(ctx, src.image, src.width, src.height, 0, 0, W, videoH);
  });

  // لوحة الرسمة تحت الفيديو
  if (ov && split > 0.001) {
    withState(ctx, () => {
      ctx.beginPath();
      ctx.rect(0, videoH, W, H - videoH);
      ctx.clip();
      const g = ctx.createLinearGradient(0, videoH, 0, H);
      g.addColorStop(0, theme.bgFrom);
      g.addColorStop(1, theme.bgTo);
      ctx.fillStyle = g;
      ctx.fillRect(0, videoH, W, H - videoH);
      ctx.globalAlpha = split;
      ctx.fillStyle = theme.accent;
      ctx.fillRect(0, videoH, W, 8);
      ctx.translate(0, videoH + 8);
      drawGraphic(ctx, ov, t, theme, H * (1 - layout.splitRatio), layout.graphicFontFamily, split);
    });
  }

  if (project.captionsEnabled && phraseK < 0.5) drawCaption(ctx, project, t, videoH, 1 - phraseK * 2);
  if (ph && phraseK > 0.001) drawPhrase(ctx, ph, t, phraseK, project);
  ctx.restore();
}

// ---------- الترجمة ----------
function drawCaption(ctx: Ctx, project: Project, t: number, areaH: number, fade: number) {
  const s = project.captionStyle;
  const w = currentWord(project.words, t);
  if (!w || fade <= 0) return;
  const sc = popScale(t - w.start, s.popScale);
  const x = W / 2;
  const y = areaH * (s.yPercent / 100);
  withState(ctx, () => {
    ctx.globalAlpha = clamp01(fade);
    scaleAt(ctx, x, y, sc);
    ctx.font = font(s.fontWeight, s.fontSize, s.fontFamily);
    ctx.fillStyle = s.color;
    const sh = s.shadow;
    if (sh > 0) {
      ctx.shadowColor = `rgba(0,0,0,${0.9 * sh})`;
      ctx.shadowBlur = 26 * sh;
      ctx.shadowOffsetY = 6 * sh;
      ctx.fillText(w.w, x, y);
      ctx.shadowColor = `rgba(0,0,0,${sh})`;
      ctx.shadowBlur = 6 * sh;
      ctx.shadowOffsetY = 2;
      ctx.fillText(w.w, x, y);
      ctx.shadowColor = "transparent";
    }
    if (s.strokeWidth > 0) {
      ctx.lineJoin = "round";
      ctx.lineWidth = s.strokeWidth * 2;
      ctx.strokeStyle = s.strokeColor;
      ctx.strokeText(w.w, x, y);
    }
    ctx.fillText(w.w, x, y);
  });
}

// ---------- العبارة ----------
function drawPhrase(ctx: Ctx, phrase: Phrase, t: number, k: number, project: Project) {
  const { theme, layout, captionStyle } = project;
  const fs = layout.phraseFontSize;
  const words = phrase.text.split(/\s+/).filter(Boolean);
  const hl = phrase.highlight.trim();
  const isHl = (w: string) => !!hl && (w === hl || w.replace(/[.,،!؟?]/g, "") === hl || (hl.includes(" ") && hl.split(/\s+/).includes(w)));
  const dt = t - phrase.start;
  const gap = 0.28 * fs;
  const pad = 0.18 * fs;
  const lineH = 1.45 * fs;
  const maxW = W - 160;

  withState(ctx, () => {
    ctx.globalAlpha = k;
    ctx.font = font(900, fs, captionStyle.fontFamily);
    const widths = words.map((w) => ctx.measureText(w).width + (isHl(w) ? pad * 2 : 0));
    // أسطر
    const lines: number[][] = [];
    let cur: number[] = [];
    let curW = 0;
    words.forEach((_, i) => {
      const add = (cur.length ? gap : 0) + widths[i];
      if (cur.length && curW + add > maxW) {
        lines.push(cur);
        cur = [i];
        curW = widths[i];
      } else {
        cur.push(i);
        curW += add;
      }
    });
    if (cur.length) lines.push(cur);

    scaleAt(ctx, W / 2, H / 2, popScale(dt, 1.08));
    const top = H / 2 - (lines.length * lineH) / 2;
    lines.forEach((line, li) => {
      const total = line.reduce((s, i, j) => s + widths[i] + (j ? gap : 0), 0);
      let xr = W / 2 + total / 2; // نبدأ من اليمين
      const cy = top + lineH * (li + 0.5);
      for (const i of line) {
        const wk = easeInOut((dt - 0.08 - i * 0.07) / 0.25);
        const cx = xr - widths[i] / 2;
        const y = cy + lerp(40, 0, wk);
        withState(ctx, () => {
          ctx.globalAlpha = k * wk;
          if (isHl(words[i])) {
            const hk = easeInOut((dt - 0.35 - i * 0.07) / 0.3);
            const bw = widths[i] * hk;
            ctx.fillStyle = theme.highlight;
            rrect(ctx, xr - bw, y - lineH / 2 + 0.12 * fs + (lineH - fs * 1.45) / 2, bw, lineH - 0.2 * fs, 0.14 * fs);
            ctx.fill();
            ctx.fillStyle = "#111";
          } else {
            ctx.fillStyle = "#fff";
            ctx.shadowColor = "rgba(0,0,0,0.6)";
            ctx.shadowBlur = 30;
            ctx.shadowOffsetY = 8;
          }
          ctx.fillText(words[i], cx, y);
        });
        xr -= widths[i] + gap;
      }
    });
  });
}

// ---------- الرسومات ----------
interface G {
  ctx: Ctx;
  ov: Overlay;
  t: number;
  theme: Theme;
  ph: number; // ارتفاع اللوحة
  fam: string;
  alpha: number;
}

function drawGraphic(ctx: Ctx, ov: Overlay, t: number, theme: Theme, ph: number, fam: string, alpha: number) {
  const g: G = { ctx, ov, t, theme, ph, fam, alpha };
  switch (ov.type) {
    case "list":
      return drawList(g);
    case "compare":
      return drawCompare(g);
    case "bigNumber":
      return drawBigNumber(g);
    case "cost":
      return drawCost(g);
    case "convert":
      return drawConvert(g);
  }
}

const PAD_T = 46;
const PAD_X = 56;
const PAD_B = 56;
const TITLE_H = 74;

/** يرسم العنوان ويرجع بداية منطقة المحتوى */
function drawTitle(g: G, y = PAD_T): number {
  const { ctx, ov, t, theme, fam, alpha } = g;
  if (!ov.title) return y;
  const k = easeOutCubic((t - ov.start - 0.15) / 0.4);
  withState(ctx, () => {
    ctx.globalAlpha = alpha * k;
    ctx.font = font(900, 62, fam);
    ctx.fillStyle = theme.accent;
    ctx.fillText(ov.title!, W / 2, y + TITLE_H / 2 + lerp(-24, 0, k), W - PAD_X * 2);
  });
  return y + TITLE_H + 28;
}

function drawEmoji(ctx: Ctx, icon: string, x: number, y: number, size: number) {
  ctx.font = emojiFont(size);
  ctx.fillStyle = "#fff";
  ctx.fillText(icon, x, y + size * 0.04);
}

// قائمة
function drawList(g: G) {
  const { ctx, ov, t, theme, ph, fam, alpha } = g;
  const top0 = drawTitle(g);
  const n = ov.items.length;
  if (!n) return;
  const cols = n <= 3 ? n : n === 4 ? 2 : 3;
  const rows = Math.ceil(n / cols);
  const size = Math.max(80, Math.min(rows > 1 ? 190 : 240, (ph - (ov.title ? 200 : 110)) / rows - 90));
  const hasValue = ov.items.some((i) => i.value);
  const itemH = size + 18 + 60 + (hasValue ? 56 : 0);
  const totalH = rows * itemH + (rows - 1) * 36;
  const areaH = ph - PAD_B - top0;
  const top = top0 + Math.max(0, (areaH - totalH) / 2);
  const colW = (W - PAD_X * 2 - (cols - 1) * 24) / cols;

  ov.items.forEach((it, i) => {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const cx = W - PAD_X - colW * (c + 0.5) - c * 24;
    const y0 = top + r * (itemH + 36);
    const a = itemIn(t, it.at);
    withState(ctx, () => {
      ctx.globalAlpha = alpha * a.opacity;
      scaleAt(ctx, cx, y0 + size / 2, a.scale);
      ctx.beginPath();
      ctx.arc(cx, y0 + size / 2, size / 2 - 3, 0, Math.PI * 2);
      ctx.fillStyle = theme.cardBg;
      ctx.shadowColor = theme.accent + "55";
      ctx.shadowBlur = 40 * a.k;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = 6;
      ctx.strokeStyle = theme.accent;
      ctx.stroke();
      drawEmoji(ctx, it.icon, cx, y0 + size / 2, size * 0.52);
    });
    const b = itemIn(t, it.at + 0.08);
    withState(ctx, () => {
      ctx.globalAlpha = alpha * b.opacity;
      ctx.font = font(800, 50, fam);
      ctx.fillStyle = theme.text;
      ctx.fillText(it.label, cx, y0 + size + 18 + 30 + lerp(20, 0, b.k), colW + 10);
      if (it.value) {
        ctx.font = font(900, 40, fam);
        ctx.fillStyle = theme.accent;
        ctx.fillText(it.value, cx, y0 + size + 18 + 60 + 30, colW + 10);
      }
    });
  });
}

// بطاقة (مقارنة / تحويل)
interface CardOpts {
  w: number;
  bg: string;
  fg: string;
  border: string;
  valueColor: string;
  tag?: { text: string; color: string };
}
function cardLayout(ctx: Ctx, it: OverlayItem, o: CardOpts, fam: string) {
  ctx.font = font(900, 48, fam);
  const label = wrap(ctx, it.label, o.w - 36);
  const parts = [(o.tag ? 46 : 0), 121, label.length * 58, it.value ? 70 : 0].filter(Boolean);
  const h = 52 + parts.reduce((s, p) => s + p, 0) + (parts.length - 1) * 10;
  return { label, h };
}
function drawCard(ctx: Ctx, it: OverlayItem, cx: number, top: number, o: CardOpts, fam: string, t: number) {
  const { label, h } = cardLayout(ctx, it, o, fam);
  rrect(ctx, cx - o.w / 2, top, o.w, h, 34);
  ctx.fillStyle = o.bg;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = o.border;
  ctx.stroke();
  let y = top + 26;
  if (o.tag) {
    ctx.font = font(900, 38, fam);
    ctx.fillStyle = o.tag.color;
    ctx.fillText(o.tag.text, cx, y + 23);
    y += 46 + 10;
  }
  drawEmoji(ctx, it.icon, cx, y + 60, 110);
  y += 121 + 10;
  ctx.font = font(900, 48, fam);
  ctx.fillStyle = o.fg;
  textLines(ctx, label, cx, y, 58);
  y += label.length * 58 + 10;
  if (it.value) {
    ctx.font = font(900, 58, fam);
    ctx.fillStyle = o.valueColor;
    ctx.fillText(countUp(it.value, t, it.at + 0.1), cx, y + 35, o.w - 24);
  }
  return h;
}

// مقارنة / ميزان الفرق
function drawCompare(g: G) {
  const { ctx, ov, t, theme, fam, alpha } = g;
  const top = drawTitle(g);
  const [a, b] = ov.items;
  const na = a?.value ? parseNumber(a.value)?.num : undefined;
  const nb = b?.value ? parseNumber(b.value)?.num : undefined;
  let target = 0;
  if (na !== undefined && nb !== undefined && na !== nb) target = na > nb ? 7 : -7; // الكفة الأثقل تنزل
  const shown = (b ? clamp01((t - b.at) / 0.6) : 0) * clamp01((t - (a?.at ?? ov.start)) / 0.6);
  const swing = Math.sin((t - ov.start) * 5) * 6 * Math.exp(-(t - ov.start) * 1.6);
  const angle = ((target * easeOutCubic(shown) + swing) * Math.PI) / 180;
  const beamIn = easeOutCubic((t - ov.start - 0.1) / 0.5);
  const cx = W / 2;
  const beamY = top + 41;
  const half = (W - PAD_X * 2 - 340) / 2;

  withState(ctx, () => {
    ctx.globalAlpha = alpha * beamIn;
    ctx.fillStyle = theme.accent;
    rrect(ctx, cx - 13, top + 40, 26, 100, [13, 13, 4, 4]);
    ctx.fill();
    withState(ctx, () => {
      ctx.translate(cx, beamY);
      ctx.rotate(angle);
      rrect(ctx, -half, -7, half * 2, 14, 7);
      ctx.fill();
    });
    [a, b].forEach((it, i) => {
      if (!it) return;
      const dir = i === 0 ? 1 : -1; // الأول يمين
      const ex = cx + dir * Math.cos(angle) * half;
      const ey = beamY + dir * Math.sin(angle) * half;
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ex - 60, ey + 70);
      ctx.lineTo(ex, ey);
      ctx.lineTo(ex + 60, ey + 70);
      ctx.stroke();
      const k = itemIn(t, it.at);
      withState(ctx, () => {
        ctx.globalAlpha = alpha * beamIn * k.opacity;
        scaleAt(ctx, ex, ey + 68 + 150, k.scale);
        drawCard(ctx, it, ex, ey + 68, { w: 340, bg: theme.cardBg, fg: theme.text, border: theme.accent + "88", valueColor: theme.accent }, fam, t);
      });
    });
    const vs = itemIn(t, ov.start + 0.2);
    withState(ctx, () => {
      ctx.font = font(900, 44, fam);
      const tw = ctx.measureText("الفرق").width;
      const vy = top + 150 + 35;
      scaleAt(ctx, cx, vy, vs.scale);
      ctx.fillStyle = theme.accent;
      rrect(ctx, cx - tw / 2 - 26, vy - 35, tw + 52, 70, 35);
      ctx.fill();
      ctx.fillStyle = theme.bgTo;
      ctx.fillText("الفرق", cx, vy + 2);
    });
  });
}

// رقم كبير
function drawBigNumber(g: G) {
  const { ctx, ov, t, theme, ph, fam, alpha } = g;
  const it = ov.items[0];
  if (!it) return;
  const len = it.label.length;
  const fs = Math.min(ph * 0.42, len <= 4 ? 330 : len <= 7 ? 230 : 160);
  ctx.font = font(800, 56, fam);
  const capLines = it.value ? wrap(ctx, it.value, W * 0.8) : [];
  const parts = [ov.title ? TITLE_H : 0, 120, fs * 1.05, capLines.length * 73].filter(Boolean);
  const total = parts.reduce((s, p) => s + p, 0) + (parts.length - 1) * 12;
  let y = PAD_T + Math.max(0, (ph - PAD_T - PAD_B - total) / 2);
  if (ov.title) y = drawTitle(g, y) - 28 + 12;
  const a = itemIn(t, it.at, 0.55);
  withState(ctx, () => {
    ctx.globalAlpha = alpha * a.opacity;
    scaleAt(ctx, W / 2, y + 60, a.scale);
    drawEmoji(ctx, it.icon, W / 2, y + 60, 120);
  });
  y += 120 + 12;
  const glow = 0.5 + 0.5 * Math.sin((t - it.at) * 3);
  withState(ctx, () => {
    ctx.globalAlpha = alpha * a.opacity;
    const cy = y + (fs * 1.05) / 2;
    scaleAt(ctx, W / 2, cy, a.scale);
    ctx.direction = "ltr";
    ctx.font = font(900, fs, fam);
    ctx.fillStyle = theme.accent;
    ctx.shadowColor = theme.accent + "66";
    ctx.shadowBlur = 30 + 30 * glow;
    ctx.fillText(countUp(it.label, t, it.at), W / 2, cy, W - PAD_X * 2);
  });
  y += fs * 1.05 + 12;
  if (capLines.length) {
    const k2 = easeOutCubic((t - it.at - 0.4) / 0.4);
    withState(ctx, () => {
      ctx.globalAlpha = alpha * k2;
      ctx.font = font(800, 56, fam);
      ctx.fillStyle = theme.text;
      textLines(ctx, capLines, W / 2, y + lerp(20, 0, k2), 73);
    });
  }
}

// تكاليف
function drawCost(g: G) {
  const { ctx, ov, t, theme, ph, fam, alpha } = g;
  const top0 = drawTitle(g);
  const items = ov.items;
  if (!items.length) return;
  const parsed = items.map((i) => (i.value ? parseNumber(i.value) : null));
  const canSum = items.length >= 2 && parsed.every(Boolean);
  const lastAt = Math.max(...items.map((i) => i.at), ov.start);
  const totalRowH = 125;
  const rowH = Math.min(140, (ph - (ov.title ? 260 : 170) - (canSum ? 150 : 0)) / items.length);
  const totalH = items.length * rowH + (items.length - 1) * 18 + (canSum ? 28 + totalRowH : 0);
  const areaH = ph - PAD_B - top0;
  let y = top0 + Math.max(0, (areaH - totalH) / 2);
  const x0 = PAD_X;
  const x1 = W - PAD_X;

  items.forEach((it) => {
    const a = itemIn(t, it.at, 0.4);
    const cy = y + rowH / 2;
    withState(ctx, () => {
      ctx.globalAlpha = alpha * a.opacity;
      ctx.translate(lerp(-120, 0, easeOutCubic(a.k)), 0);
      rrect(ctx, x0, y, x1 - x0, rowH, 26);
      ctx.fillStyle = theme.cardBg;
      ctx.fill();
      const fs = rowH * 0.42;
      // الأيقونة يمين
      ctx.textAlign = "right";
      ctx.font = emojiFont(rowH * 0.5);
      ctx.fillStyle = "#fff";
      const iconW = ctx.measureText(it.icon).width;
      ctx.fillText(it.icon, x1 - 34, cy + rowH * 0.02);
      ctx.font = font(800, fs, fam);
      ctx.fillStyle = theme.text;
      const labelX = x1 - 34 - iconW - 22;
      ctx.fillText(it.label, labelX, cy);
      const labelW = ctx.measureText(it.label).width;
      let valueW = 0;
      if (it.value) {
        ctx.textAlign = "left";
        ctx.font = font(900, fs, fam);
        ctx.fillStyle = theme.accent;
        const v = countUp(it.value, t, it.at + 0.1, 0.6);
        ctx.fillText(v, x0 + 34, cy);
        valueW = ctx.measureText(v).width;
      }
      const d0 = x0 + 34 + valueW + 22;
      const d1 = labelX - labelW - 22;
      if (d1 > d0) {
        ctx.setLineDash([4, 10]);
        ctx.lineCap = "round";
        ctx.lineWidth = 4;
        ctx.strokeStyle = theme.text + "44";
        ctx.beginPath();
        ctx.moveTo(d0, cy + fs * 0.25);
        ctx.lineTo(d1, cy + fs * 0.25);
        ctx.stroke();
      }
    });
    y += rowH + 18;
  });

  const first = parsed.find(Boolean);
  if (canSum && first) {
    y += 10;
    const k = easeOutCubic((t - lastAt - 0.5) / 0.5);
    const sum = parsed.reduce((s, x) => s + (x?.num ?? 0), 0) * k;
    const cy = y + totalRowH / 2;
    withState(ctx, () => {
      ctx.globalAlpha = alpha * k;
      scaleAt(ctx, W / 2, cy, lerp(0.8, 1, k));
      rrect(ctx, x0, y, x1 - x0, totalRowH, 26);
      ctx.fillStyle = theme.accent;
      ctx.fill();
      ctx.font = font(900, 62, fam);
      ctx.fillStyle = theme.bgTo;
      ctx.textAlign = "right";
      ctx.fillText("المجموع", x1 - 38, cy);
      ctx.textAlign = "left";
      ctx.fillText(`${first.prefix}${formatNumber(sum, first.decimals, true)}${first.suffix}`, x0 + 38, cy);
    });
  }
}

// تحويل (من ← إلى)
function drawConvert(g: G) {
  const { ctx, ov, t, theme, ph, fam, alpha } = g;
  const top = drawTitle(g);
  const [from, to] = ov.items;
  const cardW = 360;
  const cy = top + (ph - PAD_B - top) / 2;
  const cards: [OverlayItem | undefined, number, boolean][] = [
    [from, W - 60 - cardW / 2, false],
    [to, 60 + cardW / 2, true],
  ];
  for (const [it, cx, hl] of cards) {
    if (!it) continue;
    const o: CardOpts = {
      w: cardW,
      bg: hl ? theme.accent : theme.cardBg,
      fg: hl ? theme.bgTo : theme.text,
      border: theme.accent,
      valueColor: hl ? theme.bgTo : theme.text,
      tag: { text: hl ? "إلى" : "من", color: hl ? theme.bgTo : theme.accent },
    };
    const { h } = cardLayout(ctx, it, o, fam);
    const a = itemIn(t, it.at);
    withState(ctx, () => {
      ctx.globalAlpha = alpha * a.opacity;
      scaleAt(ctx, cx, cy, a.scale);
      drawCard(ctx, it, cx, cy - h / 2, o, fam, t);
    });
  }
  if (to) {
    const fromAt = from?.at ?? ov.start;
    const k = easeInOut((t - fromAt - 0.3) / Math.max(0.4, to.at - fromAt - 0.1));
    if (k > 0) {
      withState(ctx, () => {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 10;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(630, cy);
        ctx.lineTo(lerp(630, 470, k), cy);
        ctx.stroke();
        if (k > 0.95) {
          ctx.beginPath();
          ctx.moveTo(488, cy - 22);
          ctx.lineTo(458, cy);
          ctx.lineTo(488, cy + 22);
          ctx.stroke();
        }
      });
    }
  }
}

/** يحمّل كل الخطوط المستخدمة قبل الرسم (ضروري للتصدير) */
export async function loadFonts(project: Project) {
  const fams = new Set([project.captionStyle.fontFamily, project.layout.graphicFontFamily, "Cairo"]);
  await Promise.all(
    [...fams].flatMap((f) => [400, 700, 800, 900].map((w) => document.fonts.load(`${w} 64px "${f}"`, "أبجد 123").catch(() => null))),
  );
  await document.fonts.ready;
}
