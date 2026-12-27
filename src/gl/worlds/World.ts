import {
  HalfFloatType, LinearFilter, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer, WebGLRenderTarget,
} from 'three';
import type { Quality } from '../../film/quality';

export interface WorldState {
  /** Progress through this world while it is on screen, 0 to 1. */
  p: number;
  time: number;
  aspect: number;
  pointerX: number;
  pointerY: number;
  /** 0 on the display, 1 when the visitor has stepped inside (case study). */
  dive: number;
  /** Scroll position inside the case study, 0 to 1. */
  read: number;
}

export interface World {
  scene: Scene;
  camera: PerspectiveCamera;
  update(s: WorldState): void;
}

export interface WorldContext {
  renderer: WebGLRenderer;
  env: Texture;
  q: Quality;
  tall: boolean;
}

/** A world and the texture it is filmed into. Nothing is rendered unless someone is looking. */
export class Screen {
  readonly target: WebGLRenderTarget;
  constructor(
    readonly world: World,
    q: Quality,
  ) {
    this.target = new WebGLRenderTarget(4, 4, {
      type: HalfFloatType, samples: q.msaa ? Math.min(4, q.msaa) : 2, minFilter: LinearFilter, magFilter: LinearFilter, stencilBuffer: false,
    });
  }
  size(w: number, h: number) {
    this.target.setSize(Math.max(4, Math.round(w)), Math.max(4, Math.round(h)));
  }
  film(r: WebGLRenderer, s: WorldState) {
    this.world.update(s);
    const auto = r.autoClear;
    r.autoClear = true;
    r.setRenderTarget(this.target);
    r.render(this.world.scene, this.world.camera);
    r.autoClear = auto;
  }
}

export type WorldMaker = (c: WorldContext) => Promise<World>;
