import { useSyncExternalStore } from "react";

/** مخزن زمن التشغيل — مستقل عن React حتى لا يُعاد رسم المحرر كاملاً كل إطار */
type Listener = () => void;
let current = 0;
const listeners = new Set<Listener>();

export const clock = {
  get: () => current,
  set(t: number) {
    if (t === current) return;
    current = t;
    listeners.forEach((l) => l());
  },
  /** إعادة الرسم بدون تغيير الزمن */
  notify() {
    listeners.forEach((l) => l());
  },
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useTime(): number {
  return useSyncExternalStore(clock.subscribe, clock.get, clock.get);
}
