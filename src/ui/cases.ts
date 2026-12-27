import { projects } from '../data/profile';
import { rig } from '../film/rig';
import { SHOW } from '../film/scenes';
import { ui } from '../film/store';

/** The 3D side registers itself here, so the still version never has to load it. */
export const flight: {
  arrive: (T: number) => Promise<void>;
  dive: (to: 0 | 1) => Promise<void>;
  hold: (on: boolean) => void;
} = {
  arrive: async () => {},
  dive: async () => {},
  hold: () => {},
};

let cameFrom: HTMLElement | null = null;
let busy = false;

export const caseFromHash = () => projects.findIndex((p) => `#${p.id}` === location.hash);

export async function openCase(k: number, from?: HTMLElement | null, push = true) {
  if (busy || ui.get().open === k) return;
  busy = true;
  cameFrom = from ?? null;
  const s = SHOW[k];
  if (ui.get().mode === 'film') {
    if (rig.T < s.in + 0.12 || rig.T > s.out + 0.02) await flight.arrive(s.hold);
    flight.hold(true);
    rig.diveInto = k;
    rig.read = 0;
  }
  if (push) history.pushState({ case: k }, '', `#${projects[k].id}`);
  ui.set({ open: k });
  await flight.dive(1);
  busy = false;
}

export async function closeCase(pop = false) {
  if (ui.get().open < 0) return;
  if (!pop && history.state && 'case' in history.state) return history.back(); // popstate brings us back here
  if (!pop) history.replaceState(null, '', location.pathname + location.search);
  ui.set({ open: -1 });
  await flight.dive(0);
  flight.hold(false);
  rig.read = 0;
  cameFrom?.focus({ preventScroll: true });
  cameFrom = null;
}

/** Straight from one case study to the next: come up for air, let the picture change, go back in. */
export async function nextCase(k: number) {
  if (ui.get().mode === 'film') {
    ui.set({ open: -1 });
    await flight.dive(0);
    flight.hold(false);
  }
  history.replaceState({ case: k }, '', `#${projects[k].id}`);
  await openCase(k, cameFrom, false);
}
