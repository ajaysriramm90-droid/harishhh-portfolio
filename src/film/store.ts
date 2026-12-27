import { useSyncExternalStore } from 'react';
import type { SceneId } from './scenes';

/** The few things React needs to know about. */
export interface UI {
  /** `film`: the full experience. `still`: reduced motion or no WebGL2. */
  mode: 'film' | 'still';
  phase: 'loading' | 'ready';
  scene: SceneId;
  /** Index of the open case study, or -1. */
  open: number;
  sound: boolean;
  skill: number;
  project: number;
}

let state: UI = { mode: 'film', phase: 'loading', scene: 'top', open: -1, sound: false, skill: -1, project: -1 };
const initial = state;
const listeners = new Set<() => void>();

export const ui = {
  get: () => state,
  set(next: Partial<UI>) {
    if ((Object.keys(next) as (keyof UI)[]).every((k) => state[k] === next[k])) return;
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

export function useUI<T>(pick: (s: UI) => T): T {
  return useSyncExternalStore(ui.subscribe, () => pick(state), () => pick(initial));
}
