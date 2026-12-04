import type { CSSProperties } from "react";
import type { Overlay, OverlayItem, Theme } from "../../shared/types";
import { clamp01, easeInOut, easeOutCubic, formatNumber, itemIn, lerp, parseNumber } from "../lib/anim";

interface GProps {
  overlay: Overlay;
  t: number;
  theme: Theme;
  height: number;
}

/** رسمة واحدة داخل اللوحة السفلية (عرض 1080) */
export function OverlayGraphic(props: GProps) {
  const { overlay } = props;
  switch (overlay.type) {
    case "list":
      return <ListGraphic {...props} />;
    case "compare":
      return <CompareGraphic {...props} />;
    case "bigNumber":
      return <BigNumberGraphic {...props} />;
    case "cost":
      return <CostGraphic {...props} />;
    case "convert":
      return <ConvertGraphic {...props} />;
    default:
      return null;
  }
}

function Title({ overlay, t, theme }: GProps) {
  if (!overlay.title) return null;
  const k = easeOutCubic((t - overlay.start - 0.15) / 0.4);
  return (
    <div className="g-title" style={{ opacity: k, transform: `translateY(${lerp(-24, 0, k)}px)`, color: theme.accent }}>
      {overlay.title}
    </div>
  );
}

function IconBubble({ item, t, theme, size }: { item: OverlayItem; t: number; theme: Theme; size: number }) {
  const a = itemIn(t, item.at);
  return (
    <div
      className="g-icon"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.52,
        borderColor: theme.accent,
        background: theme.cardBg,
        boxShadow: `0 0 ${40 * a.k}px ${theme.accent}55`,
        transform: `scale(${a.scale})`,
        opacity: a.opacity,
      }}
    >
      {item.icon}
    </div>
  );
}

// ---------- قائمة ----------
function ListGraphic(p: GProps) {
  const { overlay, t, theme, height } = p;
  const n = overlay.items.length;
  const cols = n <= 3 ? n : n === 4 ? 2 : 3;
  const rows = Math.ceil(n / Math.max(1, cols));
  const size = Math.min(rows > 1 ? 190 : 240, (height - (overlay.title ? 200 : 110)) / rows - 90);
  return (
    <div className="g-wrap">
      <Title {...p} />
      <div className="g-list" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {overlay.items.map((it, i) => {
          const a = itemIn(t, it.at + 0.08);
          return (
            <div key={i} className="g-list-item">
              <IconBubble item={it} t={t} theme={theme} size={size} />
              <div className="g-label" style={{ opacity: a.opacity, transform: `translateY(${lerp(20, 0, a.k)}px)` }}>
                {it.label}
              </div>
              {it.value && (
                <div className="g-sub" style={{ opacity: a.opacity, color: theme.accent }}>
                  {it.value}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- مقارنة / ميزان الفرق ----------
function CompareGraphic(p: GProps) {
  const { overlay, t, theme } = p;
  const [a, b] = overlay.items;
  const na = a?.value ? parseNumber(a.value)?.num : undefined;
  const nb = b?.value ? parseNumber(b.value)?.num : undefined;
  // الميزان يميل نحو الأثقل (الأكبر قيمة) إن وُجدت أرقام، وإلا يتأرجح ويستقر
  let target = 0;
  if (na !== undefined && nb !== undefined && na !== nb) target = na > nb ? 7 : -7; // الكفة اليمنى (الأولى) تنزل إن كانت أثقل
  const shown = (b ? clamp01((t - b.at) / 0.6) : 0) * clamp01((t - (a?.at ?? overlay.start)) / 0.6);
  const swing = Math.sin((t - overlay.start) * 5) * 6 * Math.exp(-(t - overlay.start) * 1.6);
  const angle = target * easeOutCubic(shown) + swing;
  const beamIn = easeOutCubic((t - overlay.start - 0.1) / 0.5);

  return (
    <div className="g-wrap">
      <Title {...p} />
      <div className="g-compare">
        <div className="g-beam-wrap" style={{ opacity: beamIn }}>
          <div className="g-pivot" style={{ background: theme.accent }} />
          <div className="g-beam" style={{ transform: `rotate(${angle}deg)`, background: theme.accent }}>
            {[a, b].map((it, i) =>
              it ? (
                <div
                  key={i}
                  className="g-pan"
                  style={{ [i === 0 ? "right" : "left"]: 0, transform: `rotate(${-angle}deg)` } as CSSProperties}
                >
                  <div className="g-pan-strings" style={{ borderColor: theme.accent }} />
                  <CompareCard item={it} t={t} theme={theme} />
                </div>
              ) : null,
            )}
          </div>
          <div
            className="g-vs"
            style={{
              color: theme.bgTo,
              background: theme.accent,
              transform: `translate(-50%, 0) scale(${itemIn(t, overlay.start + 0.2).scale})`,
            }}
          >
            الفرق
          </div>
        </div>
      </div>
    </div>
  );
}

function CompareCard({ item, t, theme }: { item: OverlayItem; t: number; theme: Theme }) {
  const a = itemIn(t, item.at);
  return (
    <div
      className="g-card"
      style={{ background: theme.cardBg, borderColor: theme.accent + "88", transform: `scale(${a.scale})`, opacity: a.opacity }}
    >
      <div className="g-card-icon">{item.icon}</div>
      <div className="g-card-label">{item.label}</div>
      {item.value && (
        <div className="g-card-value" style={{ color: theme.accent }}>
          <CountUp text={item.value} t={t} at={item.at + 0.1} />
        </div>
      )}
    </div>
  );
}

// ---------- رقم كبير ----------
function CountUp({ text, t, at, dur = 0.9 }: { text: string; t: number; at: number; dur?: number }) {
  const n = parseNumber(text);
  if (!n) return <>{text}</>;
  const k = easeOutCubic((t - at) / dur);
  const value = n.num * k;
  return (
    <>
      {n.prefix}
      {formatNumber(n.decimals ? value : Math.round(value), n.decimals, n.grouped)}
      {n.suffix}
    </>
  );
}

function BigNumberGraphic(p: GProps) {
  const { overlay, t, theme, height } = p;
  const it = overlay.items[0];
  if (!it) return null;
  const a = itemIn(t, it.at, 0.55);
  const len = it.label.length;
  const fontSize = Math.min(height * 0.42, len <= 4 ? 330 : len <= 7 ? 230 : 160);
  const glow = 0.5 + 0.5 * Math.sin((t - it.at) * 3);
  return (
    <div className="g-wrap g-center">
      <Title {...p} />
      <div className="g-big-icon" style={{ opacity: a.opacity, transform: `scale(${a.scale})` }}>
        {it.icon}
      </div>
      <div
        className="g-big"
        style={{
          fontSize,
          color: theme.accent,
          transform: `scale(${a.scale})`,
          opacity: a.opacity,
          textShadow: `0 0 ${30 + 30 * glow}px ${theme.accent}66`,
        }}
      >
        <CountUp text={it.label} t={t} at={it.at} />
      </div>
      {it.value && (
        <div
          className="g-big-caption"
          style={{ opacity: easeOutCubic((t - it.at - 0.4) / 0.4), transform: `translateY(${lerp(20, 0, easeOutCubic((t - it.at - 0.4) / 0.4))}px)` }}
        >
          {it.value}
        </div>
      )}
    </div>
  );
}

// ---------- تكاليف ----------
function CostGraphic(p: GProps) {
  const { overlay, t, theme, height } = p;
  const items = overlay.items;
  const parsed = items.map((i) => (i.value ? parseNumber(i.value) : null));
  const canSum = items.length >= 2 && parsed.every(Boolean);
  const lastAt = Math.max(...items.map((i) => i.at), overlay.start);
  const rowH = Math.min(140, (height - (overlay.title ? 260 : 170) - (canSum ? 150 : 0)) / Math.max(1, items.length));
  const totalK = easeOutCubic((t - lastAt - 0.5) / 0.5);
  const first = parsed.find(Boolean);
  return (
    <div className="g-wrap">
      <Title {...p} />
      <div className="g-cost">
        {items.map((it, i) => {
          const a = itemIn(t, it.at, 0.4);
          return (
            <div
              key={i}
              className="g-cost-row"
              style={{
                height: rowH,
                fontSize: rowH * 0.42,
                background: theme.cardBg,
                opacity: a.opacity,
                transform: `translateX(${lerp(-120, 0, easeOutCubic(a.k))}px)`,
              }}
            >
              <span className="g-cost-icon" style={{ fontSize: rowH * 0.5 }}>{it.icon}</span>
              <span className="g-cost-label">{it.label}</span>
              <span className="g-cost-dots" style={{ borderColor: theme.text + "44" }} />
              <span className="g-cost-value" style={{ color: theme.accent }}>
                {it.value ? <CountUp text={it.value} t={t} at={it.at + 0.1} dur={0.6} /> : null}
              </span>
            </div>
          );
        })}
        {canSum && first && (
          <div
            className="g-cost-total"
            style={{ opacity: totalK, transform: `scale(${lerp(0.8, 1, totalK)})`, background: theme.accent, color: theme.bgTo }}
          >
            <span>المجموع</span>
            <span>
              {first.prefix}
              {formatNumber(parsed.reduce((s, x) => s + (x?.num ?? 0), 0) * totalK, first.decimals, true)}
              {first.suffix}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- تحويل (من → إلى) ----------
function ConvertGraphic(p: GProps) {
  const { overlay, t, theme } = p;
  const [from, to] = overlay.items;
  const arrowK = to ? easeInOut((t - (from?.at ?? overlay.start) - 0.3) / Math.max(0.4, to.at - (from?.at ?? 0) - 0.1)) : 0;
  return (
    <div className="g-wrap">
      <Title {...p} />
      <div className="g-convert">
        {from && <ConvertCard item={from} t={t} theme={theme} tag="من" />}
        <div className="g-arrow">
          <svg viewBox="0 0 200 60" width="200" height="60">
            <line
              x1="190" y1="30" x2={lerp(190, 30, arrowK)} y2="30"
              stroke={theme.accent} strokeWidth="10" strokeLinecap="round"
            />
            {arrowK > 0.95 && (
              <polyline points="48,8 18,30 48,52" fill="none" stroke={theme.accent} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
            )}
          </svg>
        </div>
        {to && <ConvertCard item={to} t={t} theme={theme} tag="إلى" highlight />}
      </div>
    </div>
  );
}

function ConvertCard({ item, t, theme, tag, highlight }: { item: OverlayItem; t: number; theme: Theme; tag: string; highlight?: boolean }) {
  const a = itemIn(t, item.at);
  return (
    <div
      className="g-card g-convert-card"
      style={{
        background: highlight ? theme.accent : theme.cardBg,
        color: highlight ? theme.bgTo : theme.text,
        borderColor: theme.accent,
        transform: `scale(${a.scale})`,
        opacity: a.opacity,
      }}
    >
      <div className="g-tag" style={{ color: highlight ? theme.bgTo : theme.accent }}>{tag}</div>
      <div className="g-card-icon">{item.icon}</div>
      <div className="g-card-label">{item.label}</div>
      {item.value && <div className="g-card-value">{item.value}</div>}
    </div>
  );
}
