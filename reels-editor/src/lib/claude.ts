import Anthropic from "@anthropic-ai/sdk";
import { claudeKey } from "./key";
import { normalizeOverlay, uid, type Overlay, type Phrase, type Transcript } from "../../shared/types";

// اقتراح الرسومات بـ Claude — يُستدعى مباشرة من المتصفح بمفتاح المستخدم (يُحفظ على جهازه فقط)

export const CLAUDE_MODEL = "claude-opus-5-5";

export const SUGGEST_SYSTEM = `أنت محرر فيديو محترف لمقاطع الريلز العربية العمودية (9:16) لشخص يتكلم أمام الكاميرا.
مهمتك: قراءة التفريغ بتوقيت الكلمات واقتراح رسومات (overlays) وعبارات كبيرة تدعم الكلام بصرياً في لحظاتها الصحيحة.

أنواع الرسومات المتاحة:
- "list": المتكلم يعدّد أشياء (أدوات، خطوات، أسباب). كل عنصر = أيقونة إيموجي + اسم قصير (1-3 كلمات)، و"at" = ثانية نطق ذلك العنصر بالضبط من توقيت الكلمات. 2 إلى 6 عناصر.
- "compare": مقارنة أو "الفرق" بين شيئين. عنصران بالضبط (اليمين ثم اليسار)، لكل منهما أيقونة واسم وقيمة اختيارية.
- "bigNumber": رقم أو نسبة لافتة (مثل 73% أو 10 آلاف). عنصر واحد: label = الرقم كما يُعرض، value = وصف قصير للرقم.
- "cost": تكاليف/أسعار. كل عنصر: أيقونة + اسم البند + value = المبلغ مع العملة كما قالها المتكلم.
- "convert": تحويل من حالة إلى حالة (قبل → بعد، من → إلى). عنصران بالضبط: الأول "من" والثاني "إلى".

العبارات (phrases): جملة قوية/خلاصة قصيرة (3-7 كلمات) تُعرض بخط كبير والفيديو خلفها مموّه. highlight = كلمة واحدة من النص تُظلَّل بالأصفر (يجب أن تكون موجودة حرفياً داخل text).

قواعد مهمة:
- كل التوقيتات بالثواني ومأخوذة من توقيت الكلمات الفعلي. start قبل أول كلمة متعلقة بـ 0.2 ثانية تقريباً، end بعد آخر كلمة متعلقة بـ 0.4-0.8 ثانية.
- "at" لكل عنصر بين start و end ويساوي بداية الكلمة التي تذكر العنصر.
- مدة الرسمة بين 2 و 9 ثوانٍ. لا تتداخل الرسومات مع بعضها، ولا تتداخل العبارات مع الرسومات.
- لا تبالغ: رسمة لكل 8-15 ثانية تقريباً، وعبارة أو اثنتان فقط للخلاصات القوية. إذا لم يوجد مكان مناسب فأعد قوائم فارغة.
- لا تخترع معلومات غير موجودة في الكلام. النصوص بنفس لغة المتكلم ولهجته، قصيرة وواضحة.
- title عنوان قصير للرسمة (أو نص فارغ).`;

const itemSchema = {
  type: "object",
  properties: {
    icon: { type: "string", description: "إيموجي واحد" },
    label: { type: "string" },
    at: { type: "number" },
    value: { type: "string", description: "رقم/سعر/وصف أو نص فارغ" },
  },
  required: ["icon", "label", "at", "value"],
  additionalProperties: false,
} as const;

export const SUGGEST_SCHEMA = {
  type: "object",
  properties: {
    overlays: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["list", "compare", "bigNumber", "cost", "convert"] },
          start: { type: "number" },
          end: { type: "number" },
          title: { type: "string" },
          items: { type: "array", items: itemSchema },
        },
        required: ["type", "start", "end", "title", "items"],
        additionalProperties: false,
      },
    },
    phrases: {
      type: "array",
      items: {
        type: "object",
        properties: {
          start: { type: "number" },
          end: { type: "number" },
          text: { type: "string" },
          highlight: { type: "string" },
        },
        required: ["start", "end", "text", "highlight"],
        additionalProperties: false,
      },
    },
  },
  required: ["overlays", "phrases"],
  additionalProperties: false,
};

export interface Suggestion {
  overlays: Overlay[];
  phrases: Phrase[];
}

/** يقرأ التفريغ ويطلب من Claude رسومات وعبارات مناسبة للكلام */
export async function suggestOverlays(transcript: Transcript, onLog: (s: string) => void = () => {}): Promise<Suggestion> {
  if (!transcript.words.length) throw new Error("التفريغ فارغ — فرّغ الفيديو أولاً");
  const apiKey = claudeKey.get();
  if (!apiKey) throw new Error("أضف مفتاح Claude API من زر 🔑 أولاً");
  // كل كلمة بسطر: start-end كلمة — مضغوط وسهل الاقتباس للتوقيت
  const lines = transcript.words.map((w) => `${w.start.toFixed(2)}-${w.end.toFixed(2)} ${w.w}`).join("\n");
  const duration = transcript.words[transcript.words.length - 1].end;

  // المفتاح يُرسل من المتصفح مباشرة إلى api.anthropic.com فقط
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  onLog(`Claude يقرأ ${transcript.words.length} كلمة …`);

  let msg;
  try {
    const stream = client.beta.messages.stream({
      model: CLAUDE_MODEL,
      max_tokens: 32000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high", format: { type: "json_schema", schema: SUGGEST_SCHEMA } },
      system: SUGGEST_SYSTEM,
      messages: [
        {
          role: "user",
          content: `مدة المقطع: ${duration.toFixed(1)} ثانية. اللغة: ${transcript.language}.\nالتفريغ (بداية-نهاية الكلمة):\n${lines}\n\nاقترح الرسومات والعبارات.`,
        },
      ],
    });
    msg = await stream.finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("مفتاح Claude غير صحيح — غيّره من زر 🔑");
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error("المفتاح ما عنده صلاحية لهذا الموديل");
    if (e instanceof Anthropic.RateLimitError) throw new Error("تجاوزت حد الطلبات — حاول بعد قليل");
    if (e instanceof Anthropic.APIConnectionError) throw new Error("تعذّر الاتصال بـ Claude — تأكد من الإنترنت");
    if (e instanceof Anthropic.APIError) throw new Error(`خطأ من Claude API: ${e.message}`);
    throw e;
  }

  if (msg.stop_reason === "refusal") throw new Error("رفض النموذج الطلب");
  if (msg.stop_reason === "max_tokens") throw new Error("انقطع الرد (max_tokens)");
  const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let parsed: { overlays: Partial<Overlay>[]; phrases: Partial<Phrase>[] };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("رد Claude ليس JSON صالحاً");
  }
  return sanitize(parsed, duration);
}

function sanitize(raw: { overlays: Partial<Overlay>[]; phrases: Partial<Phrase>[] }, duration: number): Suggestion {
  const clamp = (t: number) => Math.min(Math.max(0, +t || 0), duration + 1);
  const overlays = (raw.overlays ?? [])
    .map((o) => {
      const ov = normalizeOverlay({ ...o, start: clamp(o.start ?? 0), end: clamp(o.end ?? 0) });
      ov.items = ov.items.map(({ value, ...it }) => ({
        ...it,
        at: Math.min(Math.max(it.at, ov.start), ov.end - 0.1),
        ...(value?.trim() ? { value: value.trim() } : {}),
      }));
      return ov;
    })
    .filter((o) => o.end - o.start >= 0.5 && o.items.length)
    .sort((a, b) => a.start - b.start);

  const phrases: Phrase[] = (raw.phrases ?? [])
    .map((p) => {
      const text = String(p.text ?? "").trim();
      const highlight = String(p.highlight ?? "").trim();
      return {
        id: uid("ph"),
        start: clamp(p.start ?? 0),
        end: clamp(p.end ?? 0),
        text,
        highlight: text.includes(highlight) ? highlight : "",
      };
    })
    .filter((p) => p.text && p.end - p.start >= 0.5)
    .sort((a, b) => a.start - b.start);

  return { overlays, phrases };
}
