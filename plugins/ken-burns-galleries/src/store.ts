import { useState, useEffect } from "./react";

const isObj = (v: any) => v && typeof v === "object" && !Array.isArray(v);

/** Deep-merge saved values over defaults (arrays are replaced, not merged). */
export function mergeDeep<T>(base: T, over: any): T {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
  const out: any = { ...base };
  for (const k of Object.keys(over)) {
    out[k] = isObj((base as any)[k]) ? mergeDeep((base as any)[k], over[k]) : over[k];
  }
  return out;
}

/** Tiny persisted store with a React hook. */
export function createStore<T extends object>(key: string, defaults: T) {
  const clone = () => JSON.parse(JSON.stringify(defaults)) as T;
  let state: T;
  try {
    const raw = localStorage.getItem(key);
    state = raw ? mergeDeep(clone(), JSON.parse(raw)) : clone();
  } catch {
    state = clone();
  }
  const listeners = new Set<() => void>();

  const api = {
    get: (): T => state,
    update(fn: (s: T) => T) {
      state = fn(state);
      try {
        localStorage.setItem(key, JSON.stringify(state));
      } catch {
        /* ignore */
      }
      listeners.forEach((l) => l());
    },
    patch(p: Partial<T>) {
      api.update((s) => ({ ...s, ...p }));
    },
    reset() {
      api.update(() => clone());
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    use(): T {
      const [s, setS] = useState(state);
      useEffect(() => {
        setS(state);
        return api.subscribe(() => setS(state));
      }, []);
      return s;
    },
  };
  return api;
}
