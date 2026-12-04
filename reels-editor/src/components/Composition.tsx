import { memo, type ReactNode } from "react";
import type { Overlay, Phrase, Project, Word } from "../../shared/types";
import { easeInOut, lerp, popScale, presence } from "../lib/anim";
import { OverlayGraphic } from "./Graphics";

export const STAGE_W = 1080;
export const STAGE_H = 1920;

interface Props {
  project: Project;
  t: number;
  /** طبقة الفيديو: <video> في المحرر أو <img> لإطار في التصدير */
  media: ReactNode;
}

export function activeOverlay(overlays: Overlay[], t: number) {
  return overlays.find((o) => t >= o.start && t <= o.end);
}
export function activePhrase(phrases: Phrase[], t: number) {
  return phrases.find((p) => t >= p.start && t <= p.end);
}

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

/**
 * الإطار الكامل 1080x1920 — دالة نقية في الزمن t.
 * تُستخدم في المعاينة وفي صفحة التصدير.
 */
export function Composition({ project, t, media }: Props) {
  const { layout, theme } = project;
  const ov = activeOverlay(project.overlays, t);
  const ph = activePhrase(project.phrases, t);

  // تقدم الانقسام (فيديو فوق + رسمة تحت)
  const split = ov ? easeInOut(presence(t, ov.start, ov.end, 0.4, 0.35)) : 0;
  const videoH = lerp(STAGE_H, STAGE_H * layout.splitRatio, split);
  // العبارة: تمويه الفيديو
  const phraseK = ph ? easeInOut(presence(t, ph.start, ph.end, 0.3, 0.3)) : 0;

  return (
    <div className="stage" style={{ width: STAGE_W, height: STAGE_H, background: "#000" }}>
      <div
        className="stage-video"
        style={{
          height: videoH,
          filter: phraseK > 0.001 ? `blur(${(layout.phraseBlur * phraseK).toFixed(2)}px) brightness(${lerp(1, 0.6, phraseK)})` : undefined,
          transform: phraseK > 0.001 ? `scale(${lerp(1, 1.08, phraseK)})` : undefined,
        }}
      >
        {media}
      </div>

      {ov && split > 0.001 && (
        <div
          className="stage-graphic"
          style={{
            top: videoH,
            height: STAGE_H - videoH,
            background: `linear-gradient(180deg, ${theme.bgFrom} 0%, ${theme.bgTo} 100%)`,
            color: theme.text,
            fontFamily: `"${layout.graphicFontFamily}", sans-serif`,
          }}
        >
          <div className="stage-graphic-edge" style={{ background: theme.accent, opacity: split }} />
          <div style={{ height: STAGE_H * (1 - layout.splitRatio), opacity: split }}>
            <OverlayGraphic overlay={ov} t={t} theme={theme} height={STAGE_H * (1 - layout.splitRatio)} />
          </div>
        </div>
      )}

      {project.captionsEnabled && phraseK < 0.5 && (
        <Caption project={project} t={t} areaH={videoH} fade={1 - phraseK * 2} />
      )}

      {ph && phraseK > 0.001 && <PhraseCard phrase={ph} t={t} k={phraseK} project={project} />}
    </div>
  );
}

const Caption = memo(function Caption({ project, t, areaH, fade }: { project: Project; t: number; areaH: number; fade: number }) {
  const s = project.captionStyle;
  const w = currentWord(project.words, t);
  if (!w) return null;
  const sc = popScale(t - w.start, s.popScale);
  const sh = s.shadow;
  return (
    <div
      className="caption"
      style={{
        top: areaH * (s.yPercent / 100),
        opacity: fade,
      }}
    >
      <span
        style={{
          fontFamily: `"${s.fontFamily}", sans-serif`,
          fontSize: s.fontSize,
          fontWeight: s.fontWeight,
          color: s.color,
          transform: `scale(${sc.toFixed(4)})`,
          WebkitTextStroke: s.strokeWidth > 0 ? `${s.strokeWidth}px ${s.strokeColor}` : undefined,
          paintOrder: "stroke fill",
          textShadow: sh > 0
            ? `0 ${6 * sh}px ${26 * sh}px rgba(0,0,0,${0.9 * sh}), 0 2px ${6 * sh}px rgba(0,0,0,${sh}), 0 0 2px rgba(0,0,0,${0.6 * sh})`
            : undefined,
        }}
      >
        {w.w}
      </span>
    </div>
  );
});

function PhraseCard({ phrase, t, k, project }: { phrase: Phrase; t: number; k: number; project: Project }) {
  const { theme, layout, captionStyle } = project;
  const words = phrase.text.split(/\s+/).filter(Boolean);
  const hl = phrase.highlight.trim();
  const dt = t - phrase.start;
  return (
    <div className="phrase" style={{ opacity: k }}>
      <div
        className="phrase-text"
        style={{
          fontFamily: `"${captionStyle.fontFamily}", sans-serif`,
          fontSize: layout.phraseFontSize,
          transform: `scale(${popScale(dt, 1.08).toFixed(4)})`,
        }}
      >
        {words.map((word, i) => {
          // كل كلمة تدخل بعد سابقتها بقليل
          const wk = easeInOut((dt - 0.08 - i * 0.07) / 0.25);
          const isHl = hl && (word === hl || word.replace(/[.,،!؟?]/g, "") === hl || (hl.includes(" ") && hl.split(/\s+/).includes(word)));
          const hk = easeInOut((dt - 0.35 - i * 0.07) / 0.3);
          return (
            <span
              key={i}
              className="phrase-word"
              style={{ opacity: wk, transform: `translateY(${lerp(40, 0, wk)}px)` }}
            >
              {isHl ? (
                <span className="phrase-hl" style={{ color: "#111" }}>
                  <span
                    className="phrase-hl-bg"
                    style={{ background: theme.highlight, transform: `scaleX(${hk})` }}
                  />
                  <span style={{ position: "relative" }}>{word}</span>
                </span>
              ) : (
                word
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}
