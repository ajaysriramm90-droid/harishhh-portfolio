import {
  Color, Group, Matrix4, type PerspectiveCamera, PointLight, type Scene, SpotLight, type Texture, Vector2, Vector3, Vector4,
  type WebGLRenderer,
} from 'three';
import { proof, skills } from '../data/profile';
import { breather } from '../film/breathe';
import { type Film, makeFilm, PLACE, type Pose, wallSize } from '../film/film';
import { clamp, damp, glide, land, mix, seg, soft } from '../film/math';
import type { Quality } from '../film/quality';
import { anchors, rig } from '../film/rig';
import { END, FIGURE, SHOW } from '../film/scenes';
import { ui } from '../film/store';
import { projects } from '../data/profile';
import { Aperture, SCALE } from './aperture/Aperture';
import { Constellation } from './constellation/Constellation';
import { nodes } from './constellation/layout';
import { studioEnvironment } from './env';
import { Floor } from './Floor';
import { INK } from './materials';
import { Dust } from './particles/Dust';
import { LAYER, Swarm } from './particles/Swarm';
import { type Lamp, type Lens, Pipeline } from './post/Pipeline';
import { Ribs } from './tunnel/Ribs';
import { Tiles } from './tunnel/Tiles';
import { Name3D } from './type/Name';
import { Screen } from './worlds/World';

const LOADER_EYE = new Vector3(0, PLACE.objectA.y, PLACE.objectA.z + 27);
const HAND = new Color('#ffc690');

/**
 * Builds the world, then draws it. Everything here is driven by `rig` (where we are) and `film.pose()`
 * (what that moment looks like); it keeps no timeline of its own.
 */
export class Production {
  readonly root = new Group();
  private pipe: Pipeline;
  private env!: Texture;
  private aperture!: Aperture;
  private stars!: Constellation;
  private name!: Name3D;
  private floor!: Floor;
  private tiles!: Tiles;
  private ribs!: Ribs;
  private swarm!: Swarm;
  private dust!: Dust;
  private screens: Screen[] = [];
  private film!: Film;
  private key = new SpotLight(0xfff0de, 0, 90, 0.62, 0.85, 2);
  private hand = new PointLight(HAND, 0, 16, 1.6);
  private glow = new PointLight(INK.sodium, 0, 70, 1.7);
  private lamps: Lamp[] = [
    { pos: new Vector3(), color: INK.sodium, power: 0 },
    { pos: new Vector3(), color: HAND, power: 0 },
    { pos: new Vector3(), color: INK.sodium, power: 0 },
  ];
  private lens: Lens = {
    focus: 10, bokeh: 0, blur: 0, aberration: 0.003, bloom: 0.2, shafts: 0, shaftFrom: new Vector3(), fog: 0, exposure: 1, vignette: 0.6, grain: 0.03, fade: 0,
  };
  private w = 1;
  private h = 1;
  private dpr = 1;
  private tall = false;
  private wall = { center: PLACE.wall, radius: 17, width: 18, height: 10.5 };
  private loaded = 0;
  private built = false;
  private canGather = false;
  private a = new Vector3();
  private b = new Vector3();
  private c = new Vector3();
  private vp = new Matrix4();
  private wallTouch = new Vector4(0.5, 0.5, 0, 0);
  private stir = 0;
  private handAt = new Vector3();
  /** The low tier has no anisotropic highlights, so its lamps work a little harder. */
  private lift: number;
  private dead = false;
  /** Raised when the device cannot keep up even at its lowest resolution. 1 drops depth of field, 2 drops shafts and reflections. */
  thrift = 0;

  constructor(
    private gl: WebGLRenderer,
    private scene: Scene,
    private camera: PerspectiveCamera,
    readonly q: Quality,
  ) {
    this.pipe = new Pipeline(gl, q);
    this.lift = q.name === 'low' ? 2 : 1;
    // glass refracts a smaller copy of the scene: nobody can tell, and it halves the cost
    gl.transmissionResolutionScale = q.name === 'high' ? 0.7 : 0.5;
    scene.background = new Color(0.0021, 0.0024, 0.0029);
    this.key.castShadow = q.shadow > 0;
    this.key.shadow.mapSize.set(q.shadow || 256, q.shadow || 256);
    this.key.shadow.radius = 4;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.03;
    this.key.shadow.autoUpdate = false;
    this.root.add(this.key, this.key.target, this.hand, this.glow);
  }

  /** Step by step, giving the browser room to breathe, so the loader can animate while this runs. */
  async build(w: number, h: number, onProgress: (p: number) => void) {
    const rest = breather();
    const step = async (p: number) => {
      this.loaded = p;
      onProgress(p);
      await rest();
    };
    this.tall = w / h < 0.86;
    this.w = w;
    this.h = h;
    await Promise.all([
      document.fonts.load('600 62px "Science Gothic"'), document.fonts.load('800 100px "Science Gothic"'), document.fonts.load('500 40px "Martian Mono"'),
    ]);
    await step(0.06);
    this.env = studioEnvironment(this.gl);
    this.scene.environment = this.env;
    await step(0.14);
    this.aperture = new Aperture(this.q);
    this.aperture.root.position.copy(PLACE.objectA);
    this.stars = new Constellation(this.q, this.aperture);
    await step(0.3);
    this.swarm = new Swarm(this.q.swarm, proof.length);
    this.dust = new Dust(this.q.dust);
    // pose the object the way the particles will find it: rings level, iris nearly shut
    this.poseObject({ ...REST_POSE });
    this.root.add(this.aperture.root, this.stars.root, this.swarm.mesh, this.dust.mesh);
    this.root.updateMatrixWorld(true);
    this.swarm.object(this.aperture.solids, PLACE.objectA);
    this.swarm.upload();
    if (this.dead) return;
    this.setLayout();
    this.canGather = true;
    await step(0.42);
    this.name = new Name3D(this.q, this.tall ? 'tall' : 'wide');
    this.floor = new Floor();
    this.floor.mesh.position.y = this.name.floor;
    this.root.add(this.name.root, this.floor.mesh);
    await step(0.5);
    this.setLayout();
    this.makeWall();
    this.ribs = new Ribs(this.q);
    this.root.add(this.ribs.frames, this.ribs.lights);
    proof.forEach((x, i) => this.swarm.glyph(i, x.glyphs, this.tall ? 8.8 : 13, this.tall ? 5 : 6.2, this.tall ? 108 : 125));
    this.swarm.upload();
    await step(0.6);
    const makers = await Promise.all([import('./worlds/SolarWind'), import('./worlds/NutriScan'), import('./worlds/HireSense')]);
    const ctx = { renderer: this.gl, env: this.env, q: this.q, tall: this.tall };
    for (const [i, make] of [makers[0].solarWind, makers[1].nutriScan, makers[2].hireSense].entries()) {
      const world = await make(ctx);
      if (this.dead) return;
      this.screens.push(new Screen(world, this.q));
      await step(0.6 + (i + 1) * 0.09);
    }
    this.sizeScreens();
    // compile for the buffers these scenes are really drawn into, off the main thread where the driver allows
    this.gl.setRenderTarget(this.pipe.main);
    const jobs = [this.gl.compileAsync(this.scene, this.camera), ...this.screens.map((s) => this.gl.compileAsync(s.world.scene, s.world.camera))];
    this.gl.setRenderTarget(null);
    let done = 0;
    await Promise.all(jobs.map((j) => j.then(() => onProgress((this.loaded = 0.87 + (++done / jobs.length) * 0.08)))));
    if (this.dead) return;
    this.built = true;
    await this.rehearse(rest);
    await step(1);
  }

  /** Draws one small frame of each scene behind the loader, so nothing uploads to the GPU for the first time mid-scroll. */
  private async rehearse(rest: () => Promise<void>) {
    this.gl.info.autoReset = false;
    const [w, h, dpr] = [this.w, this.h, this.dpr];
    for (const s of this.screens) {
      s.size(64, 40);
      s.film(this.gl, { p: 0.9, time: 1, aspect: 1.6, pointerX: 0, pointerY: 0, dive: 0, read: 0 });
      await rest();
    }
    const intro = rig.intro;
    rig.intro = 1;
    this.pipe.setSize(96, 60);
    for (const T of [0, 2.2, 4.4, 9.2, 12.5, 17.4, 18.9, 24.7, 26.4, 31.8]) {
      this.draw(this.film.pose(T), T, 0.016, true);
      await rest();
    }
    rig.intro = intro;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.pipe.setSize(w * dpr, h * dpr);
    this.sizeScreens();
    this.gl.setRenderTarget(null);
  }

  private makeWall() {
    const size = wallSize(this.w / this.h, this.tall);
    Object.assign(this.wall, size);
    if (this.tiles) {
      this.root.remove(this.tiles.mesh, this.tiles.mirror);
      this.tiles.mesh.geometry.dispose();
      this.tiles.mesh.material.dispose();
      this.tiles.mirror.material.dispose();
    }
    this.tiles = new Tiles(this.tall ? this.q.tiles.tall : this.q.tiles.wide, this.wall, -this.wall.height / 2 - 0.55);
    this.root.add(this.tiles.mesh, this.tiles.mirror);
    this.swarm.wall(this.wall);
  }

  private setLayout() {
    const aspect = this.w / this.h;
    this.film = makeFilm({
      aspect, tall: this.tall, wall: wallSize(aspect, this.tall),
      name: this.name ? { portal: this.name.portal, width: this.name.width, height: this.name.height } : { portal: new Vector3(-3.3, 1, 0), width: 14.2, height: 3.7 },
    });
  }

  setSize(w: number, h: number, dpr: number) {
    const turned = w / h < 0.86 !== this.tall;
    const aspect = Math.abs(w / h - this.w / this.h) > 0.012;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.pipe.setSize(w * dpr, h * dpr);
    if (!this.built) return;
    if (turned) {
      // portrait and landscape are different films: other type, other wall, other camera
      this.tall = !this.tall;
      this.root.remove(this.name.root);
      this.name = new Name3D(this.q, this.tall ? 'tall' : 'wide');
      this.root.add(this.name.root);
      this.floor.mesh.position.y = this.name.floor;
      proof.forEach((x, i) => this.swarm.glyph(i, x.glyphs, this.tall ? 8.8 : 13, this.tall ? 5 : 6.2, this.tall ? 108 : 125));
    }
    if (turned || aspect) {
      this.setLayout();
      this.makeWall();
      this.swarm.upload();
    }
    this.sizeScreens();
  }

  private screenDive = -1;
  private sizeScreens() {
    const full = rig.dive > 0.5 ? 1 : this.q.worldScale;
    const cap = this.q.name === 'high' ? 1920 : this.q.name === 'mid' ? 1500 : 1100;
    const a = this.wall.width / this.wall.height;
    let h = this.h * this.dpr * full * 1.05, w = h * a;
    const s = Math.min(1, cap / Math.max(w, h));
    w *= s;
    h *= s;
    this.screens.forEach((x) => x.size(w, h));
  }

  private poseObject(p: Pose & { reveal?: number }) {
    const t = this.tall;
    this.aperture.root.position.copy(p.objectAt);
    this.aperture.update({
      reveal: p.objectReveal, explode: p.explode, spin: p.spin, tilt: p.tilt, iris: p.iris, core: p.core,
      lookX: rig.hand.x * p.gaze, lookY: -rig.hand.y * p.gaze, time: rig.time, strips: p.strips * p.objectReveal,
      ringOut: p.ringOut, ringTo: PLACE.gates, ringScale: 1, lensOut: p.lensOut,
      lensTo: projects.map((x) => this.stars.projectTarget(x.id, { tall: t, center: PLACE.stars })), lensScale: t ? 0.5 : 0.56,
    });
  }

  /** One frame of the film. */
  frame(dt: number) {
    if (!this.canGather) return;
    rig.time += dt;
    const t = rig.time;

    // the hand: a real pointer, or a slow idle sweep until one shows up
    const idleX = Math.sin(t * 0.42) * 0.6, idleY = Math.sin(t * 0.31 + 1) * 0.35 + 0.1;
    rig.hand.x = damp(rig.hand.x, rig.touched ? rig.pointer.x : idleX, 5.5, dt);
    rig.hand.y = damp(rig.hand.y, rig.touched ? rig.pointer.y : idleY, 5.5, dt);
    if (!this.built) rig.gather = damp(rig.gather, this.loaded * 0.96, 2.6, dt);
    this.draw(this.built ? this.film.pose(rig.T) : this.film.pose(0), this.built ? rig.T : 0, dt, false);
  }

  private draw(p: Pose, T: number, dt: number, rehearsal: boolean) {
    const { camera, w, h, dpr } = this;
    const t = rig.time;
    const I = rig.intro, D = soft(rig.dive);
    const early = T < 3.2;
    const open = early ? I : 1;

    /* ---- camera ---- */
    const eye = this.a.fromArray(p.eye), at = this.b.fromArray(p.at);
    if (early && open < 1) {
      const e = glide(clamp(open * 1.05));
      eye.lerpVectors(LOADER_EYE, eye, e);
      at.lerpVectors(PLACE.objectA, at, e);
      p.shiftY *= e;
      const f = mix(this.tall ? 58 : 38, p.fov, e);
      p.fov = f;
      if (this.tall) eye.z += (1 - e) * 8;
    }
    if (D > 0) {
      eye.lerp(this.c.set(0, 0, PLACE.wall.z + this.film.cover * 0.985), D);
      at.lerp(this.c.set(0, 0, PLACE.wall.z), D);
      p.fov = mix(p.fov, this.film.wallFov, D);
      p.roll *= 1 - D;
      p.parallax *= 1 - D;
      p.bokeh *= 1 - D;
      p.dust *= 1 - D;
    }
    const sway = 0.5 + 0.5 * (1 - Math.min(1, Math.abs(rig.v) * 3));
    camera.up.set(0, 1, 0);
    camera.position.copy(eye);
    camera.lookAt(at);
    camera.translateX((rig.hand.x * 0.62 + Math.sin(t * 0.37) * 0.07 * sway) * p.parallax);
    camera.translateY((rig.hand.y * 0.34 + Math.sin(t * 0.29 + 2) * 0.05 * sway) * p.parallax);
    camera.lookAt(at);
    camera.rotateZ(p.roll - rig.v * 0.018);
    camera.fov = p.fov + Math.abs(rig.v) * 5 * p.rush * (1 - D);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // shift lens: moves the subject aside without distorting it
    camera.projectionMatrix.elements[8] = -p.shiftX * (1 - D);
    camera.projectionMatrix.elements[9] = -p.shiftY * (1 - D);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld(true);

    /* ---- where the hand is in the scene ---- */
    const depthZ = T < 3 ? 0.4 : T > 24 && T < END + 0.18 ? PLACE.figure[clamp(FIGURE.findIndex((f) => T < f.out + 0.2), 0, 4)].z : PLACE.objectB.z + 7;
    this.c.set(rig.hand.x, rig.hand.y, 0.5).unproject(camera).sub(camera.position).normalize();
    const reach = (depthZ - camera.position.z) / (this.c.z || -1e-3);
    this.handAt.copy(camera.position).addScaledVector(this.c, clamp(reach, 0, 80));
    rig.handWorld.copy(this.handAt);

    /* ---- the object ---- */
    const solo = !p.objectOn && p.lens >= 0 && this.built && D < 0.02;
    this.aperture.root.visible = p.objectOn || solo;
    this.aperture.bare(!this.built);
    this.stars.root.visible = this.built && p.objectOn && (T < 11.5 || T > END - 0.72);
    if (early) {
      p.objectReveal = soft(seg(open, 0.02, 0.4));
      p.tilt *= soft(seg(open, 0.12, 0.7));
      p.core *= mix(0.12 + 0.5 * rig.gather, 1, land(seg(open, 0.0, 0.25))) * (1 + 2.6 * Math.exp(-(((open - 0.1) / 0.07) ** 2)) * (open > 0 ? 1 : 0));
      p.iris = mix(0.02, p.iris, soft(seg(open, 0.02, 0.5)));
    }
    if (p.objectOn) {
      this.aperture.core.visible = true;
      this.poseObject(p);
      this.aperture.root.updateMatrixWorld(true);
      projects.forEach((_, k) => this.aperture.lenses[k].getWorldPosition(this.stars.projectPos[k]));
      this.stars.update(
        { out: p.cellsOut, leave: p.cellsLeave, links: p.links, center: PLACE.stars, tall: this.tall, turn: p.helix + rig.drag, time: t, glow: soft(p.objectReveal) },
        w, h, dpr, dt,
      );
    }
    if (solo) {
      // The lens of the next project crosses the wall and the picture changes behind it. It rides on the line
      // from the camera to the liquid front, so the two stay together from any angle.
      const { width: ww, height: wh } = this.wall, s = p.lensAlong, wallZ = PLACE.wall.z;
      const size = this.tall ? 0.78 : 1.32;
      if (p.lens === 0) {
        const fly = soft(seg(s, 0, 0.62)), leave = soft(seg(s, 0.58, 1));
        this.b.set(mix(0, ww * 0.72, leave), mix(0, wh * 0.16, leave), mix(camera.position.z - 7, wallZ + 5.5, fly));
      } else {
        const front = (s * (ww / wh + 1.3) - 0.65) * wh - ww / 2;
        this.c.set(front, Math.sin(s * Math.PI) * wh * 0.1 * (p.lens === 1 ? 1 : -1), wallZ);
        this.b.lerpVectors(camera.position, this.c, 0.66);
      }
      this.aperture.solo(p.lens, this.b, size * (p.lens === 1 ? 1.34 : p.lens === 2 ? 1.13 : 1), Math.sin(s * 5) * 0.32, mix(0.7, -0.7, s));
    }
    this.aperture.core.getWorldPosition(this.lamps[0].pos);

    /* ---- the name ---- */
    const nameOn = !!this.name && p.nameOn && open > 0.12;
    if (this.name) {
      this.name.root.visible = nameOn;
      if (nameOn)
        this.name.update({
          intro: seg(open, 0.2, 1), open: p.nameOpen, pointerX: rig.handWorld.x, pointerY: rig.handWorld.y, touch: 1 - p.nameOpen, velocity: rig.v, time: t,
        }, dt);
      const f = this.floor.mesh, final = T > END - 0.72;
      f.visible = p.floor > 0.004 && (final || nameOn);
      f.position.set(0, final ? -7.15 : this.name.floor, final ? PLACE.objectB.z : 0);
      const u = f.material.uniforms;
      u.uSun.value.copy(this.lamps[0].pos);
      u.uSunPower.value = p.core * (final ? 1.3 : 1);
      u.uHand.value.copy(this.hand.position);
      u.uHandPower.value = nameOn ? 0.9 : 0;
      u.uOn.value = p.floor * (final ? 1 : soft(seg(open, 0.15, 0.6)));
      u.uCover.value = 0.74;
      f.material.depthWrite = u.uOn.value > 0.95; // while it fades in, it must not hide the particles below it
      u.uTime.value = t;
    }

    /* ---- lights ---- */
    this.glow.position.copy(this.lamps[0].pos);
    this.glow.intensity = (T > END - 0.72 ? 60 : 92) * Math.min(p.core, 2.2) * (p.objectOn ? 1 : 0);
    const nearName = 1 - soft(seg(T, 1.4, 2.4));
    const subject = this.c.copy(p.objectAt).multiplyScalar(T > END - 0.72 ? 1 : 1 - nearName);
    this.key.position.set(subject.x - 9, subject.y + 13, subject.z + 12 + 4 * (1 - nearName));
    this.key.target.position.copy(subject);
    this.key.intensity = (T < 7.6 ? 62 * this.lift + 150 * (1 - nearName) : T > END - 0.72 ? 48 * p.objectReveal : 0) * (early ? soft(seg(open, 0, 0.5)) : 1);
    this.key.shadow.needsUpdate = this.q.shadow > 0 && (T < 7.6 || T > END + 0.48);
    if (nameOn) {
      this.hand.position.set(rig.handWorld.x, rig.handWorld.y, 2.7);
      this.hand.intensity = 12 * this.lift * nearName * (1 - 0.75 * p.nameOpen) * soft(seg(open, 0.5, 1));
      this.hand.distance = 15;
    } else if (T > 11 && T < 18) {
      this.hand.position.set(camera.position.x + rig.hand.x * 3, camera.position.y + 2 + rig.hand.y * 2, camera.position.z - 5);
      this.hand.intensity = 120 * p.tunnel;
      this.hand.distance = 44;
    } else if (T > END + 0.28) {
      this.hand.position.set(rig.handWorld.x, rig.handWorld.y, PLACE.objectB.z + 9);
      this.hand.intensity = 24 * p.objectReveal;
      this.hand.distance = 30;
    } else this.hand.intensity = 0;
    this.scene.environmentIntensity = 0.95;
    this.scene.environmentRotation.set(rig.hand.y * 0.08, p.envTurn + rig.hand.x * 0.22 + (1 - open) * -1.6, 0);

    /* ---- tunnel and wall ---- */
    if (this.tiles) {
      const u = this.tiles.u;
      const on = p.tilesOn > 0.003;
      this.tiles.mesh.visible = on;
      this.tiles.mirror.visible = on && this.q.mirror && this.thrift < 2 && p.tilesForm > 0.1 && D < 0.98;
      u.uOn.value = p.tilesOn;
      u.uForm.value = p.tilesForm;
      u.uTime.value = t;
      u.uEyeZ.value = camera.position.z;
      (u.uBend.value as Vector2).set(p.bendX, p.bendY);
      u.uSpeed.value = Math.min(1, Math.abs(rig.v));
      u.uScatter.value = p.scatter;
      u.uPower.value = p.wallPower;
      u.uFlat.value = D;
      u.uSeam.value = 0.26 * (1 - D);
      u.uShade.value = (1 - D) * soft(seg(T, 17.9, 18.4));
      this.ribs.update(p.tunnel, p.bendX, p.bendY, camera.position.z);

      if (this.screens.length === 3 && p.wallPower > 0.002) {
        let show = p.show, swap = p.swap;
        if (D > 0.02) (show = rig.diveInto), (swap = 0);
        // resolve the front to a single picture whenever it is not moving, so only one world is drawn
        if (swap >= 0.999 && show < 2) (show += 1), (swap = 0);
        const next = Math.min(2, show + 1);
        const aspect = this.wall.width / this.wall.height;
        const shot = (k: number) => {
          const world = { p: p.worldP[k], time: t, aspect, pointerX: rig.hand.x, pointerY: rig.hand.y, dive: rig.diveInto === k ? D : 0, read: rig.diveInto === k ? rig.read : 0 };
          if (!rehearsal) this.screens[k].film(this.gl, world);
        };
        const res = rig.dive > 0.5 ? 1 : 0;
        if (res !== this.screenDive) (this.screenDive = res), this.sizeScreens();
        shot(show);
        if (swap > 0) shot(next);
        u.tA.value = this.screens[show].target.texture;
        u.tB.value = this.screens[swap > 0 ? next : show].target.texture;
        u.uSwap.value = swap;
        // the pointer dents the picture
        const rest = SHOW.some((s) => T > s.in && T < s.out + 0.1) && D < 0.05 ? 1 : 0;
        const px = clamp((camera.position.x + (rig.hand.x * camera.aspect * this.film.cover * Math.tan((camera.fov * Math.PI) / 360))) / this.wall.width + 0.5);
        const py = clamp((camera.position.y + rig.hand.y * this.film.cover * Math.tan((camera.fov * Math.PI) / 360)) / this.wall.height + 0.5);
        const speed = Math.hypot(rig.pointer.x - rig.hand.x, rig.pointer.y - rig.hand.y);
        this.wallTouch.set(px, py, damp(this.wallTouch.z, rest * (rig.touched ? 0.1 + Math.min(0.85, speed * 1.5) : 0), 5, dt), 0);
        (u.uTouch.value as Vector4).copy(this.wallTouch);
      }
    }

    /* ---- particles ---- */
    const gathering = early && open < 0.62;
    // resting on a figure leaves it alone; moving across it stirs it up
    this.stir = damp(this.stir, Math.min(1.5, Math.hypot(rig.pointer.x - rig.hand.x, rig.pointer.y - rig.hand.y) * 5), 4, dt);
    const sw = this.swarm;
    if (gathering) {
      const g = rig.gather;
      sw.update({
        on: 1 - soft(seg(open, 0.1, 0.6)), from: LAYER.cloud, to: LAYER.object, mix: g, offFrom: PLACE.objectA, offTo: PLACE.objectA, amp: 5.5, size: 0.034,
        power: mix(0.5, 1.05, g) + 3 * Math.exp(-(((open - 0.08) / 0.06) ** 2)) * (open > 0 ? 1 : 0), carry: 0, heat: 0.25, time: t, pointer: this.handAt, push: 0,
      }, camera, w * dpr, h * dpr, dt, null);
    } else {
      const figures = T > 24.9 && T < END + 0.18;
      sw.update({
        on: p.swarmOn, from: p.swarmFrom, to: p.swarmTo, mix: p.swarmMix, offFrom: p.swarmFromAt, offTo: p.swarmToAt, amp: T > END ? 4 : 3.4,
        size: this.tall ? 0.04 : 0.036, power: 1.15 + 1.6 * Math.exp(-(((T - END - 1.33) / 0.12) ** 2)), carry: p.carry, heat: T > END ? 0.25 : -0.12, time: t,
        pointer: this.handAt, push: figures && rig.touched ? 0.12 + this.stir : 0,
      }, camera, w * dpr, h * dpr, dt, this.screens[2]?.target.texture ?? null);
    }
    this.dust.update(p.dust * (early ? 0.35 + 0.65 * open : 1), this.lamps[0].pos, p.focus, 0.4, t, w * dpr, h * dpr, dt);

    /* ---- the haze ---- */
    this.lamps[0].power = (p.objectOn ? 0.62 : 0) * p.core * (T > END - 0.72 ? 0.3 : T > 3.4 && T < 8 ? 0.6 : 1);
    this.lamps[1].pos.copy(this.hand.position);
    this.lamps[1].power = nameOn ? 0.09 * nearName * soft(seg(open, 0.5, 1)) : 0;
    this.lamps[2].pos.set(0, 0, T < 17 ? camera.position.z - 120 : PLACE.wall.z);
    this.lamps[2].power = 7 * p.tunnel * (1 - p.tilesForm);

    const lens = this.lens;
    lens.focus = p.focus;
    lens.bokeh = this.thrift > 0 ? 0 : p.bokeh;
    lens.fog = p.fog * (1 - D);
    lens.blur = clamp(Math.abs(rig.v) * p.rush * (1 - D)) * 0.85;
    lens.aberration = this.q.name === 'low' ? 0 : 0.0032 + Math.abs(rig.v) * 0.02;
    lens.bloom = p.bloom;
    lens.shafts = this.thrift > 1 ? 0 : p.shafts * mix(0.5, 1, open);
    lens.shaftFrom.copy(this.lamps[0].pos);
    lens.exposure = p.exposure;
    lens.vignette = mix(0.62, 0.3, D);
    lens.fade = this.built || rehearsal ? 1 : soft(clamp(t / 0.9));
    this.pipe.render(this.scene, camera, lens, this.lamps, t);
    this.swarm.track(camera);
    this.dust.track(camera);
    if (!rehearsal) this.pin(p, T, dt);
  }

  /** Moves the HTML labels to where their parts are. */
  private pin(p: Pose, T: number, dt: number) {
    const { camera, w, h } = this;
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const labels = soft(seg(T, 8.25, 8.9)) * (1 - soft(seg(T, 10.4, 10.75)));
    const active = ui.get();
    skills.forEach((_, i) => {
      const a = anchors.get(`skill:${i}`);
      if (!a) return;
      a.pos.copy(this.stars.skillPos[i]);
      a.behind = this.tall ? clamp(0.5 - Math.cos(nodes[i].angle + p.helix + rig.drag) * 0.9) : 0;
      const lit = clamp((this.stars.skillLit[i] - 0.1) * 1.4);
      const quiet = active.skill >= 0 || active.project >= 0;
      a.show = labels * mix(mix(1, 0.05, a.behind), 1, quiet ? lit : 0) * (quiet ? 0.28 + 0.72 * lit : 1);
    });
    projects.forEach((_, k) => {
      const a = anchors.get(`project:${k}`);
      if (!a) return;
      a.pos.copy(this.stars.projectPos[k]);
      a.show = labels * (0.35 + 0.65 * clamp(this.stars.projectLit[k] * 1.8));
    });
    if (this.tall && active.skill >= 0 && labels > 0.5) {
      // bring the tapped skill round to the front
      const off = nodes[active.skill].angle + p.helix + rig.drag;
      rig.drag -= Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * 3.2);
    }
    this.stars.active.skill = active.skill;
    this.stars.active.project = active.project;

    const parts = soft(seg(T, 4.25, 4.75)) * (1 - soft(seg(T, 6.75, 7.1)));
    if (parts > 0 || T < 8) {
      const at = this.aperture;
      const spots: Record<string, [Group, number, number]> = {
        cells: [at.bezel, 3.1, 0.1], blades: [at.iris, 2.75, 0], rings: [at.rings[1], 2.1, 0], lenses: [at.lenses[2], 2.25, 0], core: [at.core, 0.35, 0],
      };
      for (const [id, [g, r, z]] of Object.entries(spots)) {
        const a = anchors.get(`part:${id}`);
        if (!a) continue;
        a.pos.copy(g.getWorldPosition(this.c));
        if (!this.tall) a.pos.y += (id === 'blades' || id === 'lenses' ? -1 : 1) * r * SCALE;
        a.pos.z += z * SCALE;
        a.show = parts;
      }
    }

    for (const [key, a] of anchors) {
      const vis = a.show > 0.01 && T > 3.5 && T < 11;
      if (!vis) {
        if (a.el.style.visibility !== 'hidden') a.el.style.visibility = 'hidden';
        continue;
      }
      this.c.copy(a.pos).applyMatrix4(this.vp);
      let x = (this.c.x * 0.5 + 0.5) * w;
      const y = (0.5 - this.c.y * 0.5) * h;
      if (this.tall) {
        if (key[0] === 'p' && key[1] === 'a') x = /blades|lenses/.test(key) ? w : 0;
        else if (key[0] === 's') a.el.toggleAttribute('data-flip', x > w * 0.6);
      }
      a.el.style.visibility = 'visible';
      a.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      a.el.style.opacity = a.show.toFixed(3);
      const still = a.behind > 0.62 ? 'none' : '';
      if (key[0] === 's' && a.el.style.pointerEvents !== still) a.el.style.pointerEvents = still;
    }
  }

  dispose() {
    this.dead = true;
    this.pipe.dispose();
    this.screens.forEach((s) => s.target.dispose());
    this.root.traverse((o) => {
      const m = o as unknown as { geometry?: { dispose(): void }; material?: { dispose(): void } };
      m.geometry?.dispose();
      m.material?.dispose();
    });
  }
}

const REST_POSE: Pose = {
  ...makeFilm({ aspect: 1.6, tall: false, wall: { width: 18, height: 10.5 }, name: { portal: new Vector3(-3.3, 1, 0), width: 14.2, height: 3.7 } }).pose(0),
  tilt: 0, iris: 0.02, gaze: 0, objectAt: PLACE.objectA.clone(),
};
