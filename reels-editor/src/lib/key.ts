// مفتاح Claude API — يُحفظ في متصفح المستخدم فقط
const KEY_STORAGE = "reels-editor.anthropic-key";

export const claudeKey = {
  get: () => localStorage.getItem(KEY_STORAGE) ?? "",
  set: (k: string) => (k.trim() ? localStorage.setItem(KEY_STORAGE, k.trim()) : localStorage.removeItem(KEY_STORAGE)),
};
