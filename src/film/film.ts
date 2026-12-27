import { Vector3 } from 'three';
import { clamp, curve, glide, land, launch, mix, seg, soft, window4 } from './math';
import { END, FIGURE, GATE, SHOW } from './scenes';

/** Places along the flight, in world units. The camera travels toward negative z for the whole film. */
export const PLACE = {
  objectA: new Vector3(0, 1.9, -16),
  hub: new Vector3(0, 0, -54),
  stars: new Vector3(0, 0, -14),
  gates: [-96, -156, -216].map((z) => new Vector3(0, 0, z)),
  wall: new Vector3(0, 0, -300),
  figure: [0, 1, 2, 3, 4].map((k) => new Vector3(0, 0, -318 - 24 * k)),
  objectB: new Vector3(0, 0, -446),
};

export interface Layout {
  aspect: number;
  tall: boolean;
  name: { portal: Vector3; width: number; height: number };
  wall: { width: number; height: number };
}

export const wallSize = (aspect: number, tall: boolean) =>
  tall
    ? { width: clamp(15 * aspect * 1.14, 7.4, 12.5), height: 15, radius: 11 }
    : { width: clamp(10.5 * aspect * 1.12, 15.5, 27), height: 10.5, radius: 17 };

export interface Pose {
  eye: number[];
  at: number[];
  fov: number;
  roll: number;
  shiftX: number;
  shiftY: number;
  /** How much the pointer may move the camera. */
  parallax: number;
  focus: number;
  bokeh: number;
  fog: number;
  bloom: number;
  shafts: number;
  exposure: number;
  /** Ceiling for the speed blur. Low when there is something to read. */
  rush: number;
  envTurn: number;
  nameOn: boolean;
  nameOpen: number;
  floor: number;
  objectOn: boolean;
  objectAt: Vector3;
  objectReveal: number;
  explode: number;
  spin: number;
  tilt: number;
  iris: number;
  core: number;
  gaze: number;
  ringOut: number[];
  lensOut: number[];
  strips: number;
  cellsOut: number;
  cellsLeave: number;
  links: number;
  helix: number;
  tunnel: number;
  bendX: number;
  bendY: number;
  tilesOn: number;
  tilesForm: number;
  wallPower: number;
  scatter: number;
  /** Which project is on the wall, and how far the liquid front has travelled to the next one. */
  show: number;
  swap: number;
  /** The project lens crossing in front of the wall: which one, and how far along. -1 when none is. */
  lens: number;
  lensAlong: number;
  worldP: number[];
  swarmOn: number;
  swarmFrom: number;
  swarmTo: number;
  swarmMix: number;
  swarmFromAt: Vector3;
  swarmToAt: Vector3;
  carry: number;
  dust: number;
}

/** The whole film as a function of time. No state is kept, so any scroll position, in any order, is exact. */
export function makeFilm(L: Layout) {
  const { tall, aspect } = L;
  const [ox, oy] = [L.name.portal.x, L.name.portal.y];
  const A = PLACE.objectA, H = PLACE.hub, C = PLACE.stars, W = PLACE.wall, B = PLACE.objectB;
  const reach = (fov: number) => 2 * Math.tan((fov * Math.PI) / 360);

  // distances that make each subject fit the frame it is given
  const heroFov = tall ? 42 : 35;
  const D = tall
    ? Math.max(L.name.width / (0.93 * reach(heroFov) * aspect), L.name.height / (0.62 * reach(heroFov)))
    : Math.max(L.name.width / (0.855 * reach(heroFov) * aspect), L.name.height / (0.42 * reach(heroFov)));
  const aboutFov = tall ? 38 : 30;
  const aboutD = tall ? Math.max(57, 18.5 / (reach(aboutFov) * aspect)) : clamp(73 / aspect, 35, 56);
  const starFov = tall ? 40 : 35;
  const starD = tall ? Math.max(12.6 / (reach(starFov) * aspect), 27.5 / reach(starFov)) : Math.max(27.2 / (reach(starFov) * aspect), 15.2 / reach(starFov));
  const gateFov = tall ? 62 : 46;
  const wallFov = 40;
  const cover = Math.min(L.wall.height / reach(wallFov), L.wall.width / (reach(wallFov) * aspect));
  const near = cover * (tall ? 1.05 : 1.04), back = cover * 1.34;
  const figFov = 40;
  const figD = tall ? Math.max(9.4 / (reach(figFov) * aspect), 22) : clamp(31 / aspect, 18, 25);
  const endFov = 35;
  const endD = tall ? Math.max(17 / (reach(endFov) * aspect * 0.98), 52) : clamp(46 / aspect, 25, 34);

  /** Orbit around the object: degrees off its axis, degrees above the horizon, distance. */
  const o = (turn: number, lift: number, d = 1) => {
    const a = (turn * Math.PI) / 180, e = (lift * Math.PI) / 180;
    return [A.x - Math.sin(a) * Math.cos(e) * aboutD * d, A.y + Math.sin(e) * aboutD * d, A.z + Math.cos(a) * Math.cos(e) * aboutD * d];
  };
  const s0 = C.z + starD;

  const eye = curve([
    [0, 0, 0.3, D],
    [0.45, 0, 0.32, D - 0.7],
    [1.05, ox * 0.45, mix(0.3, oy, 0.6), D * 0.55],
    [1.6, ox, oy, tall ? 2.2 : 2.6],
    [1.85, ox, oy, -0.6],
    [2.25, ox * 0.5, mix(oy, A.y, 0.6), -4.4],
    [2.75, A.x, A.y, -6.6],
    [3.02, A.x - 0.6, A.y + 0.1, -6.2],
    [3.6, ...o(40, 13, 0.6)],
    [4.4, ...o(50, 15)],
    [5.5, ...o(63, 5, 1.01)],
    [6.6, ...o(76, -9, 1.02)],
    [7.2, ...o(70, -12, 0.92)],
    [7.75, -13, 0.4, s0 + 3],
    [8.35, 0, 0.5, s0 + 0.6],
    [9.4, tall ? 0.4 : 1.7, tall ? 0.3 : -0.5, s0],
    [10.4, tall ? -0.3 : -1.1, 0.35, s0 - 0.9],
    [10.85, 0, 0.1, mix(s0, C.z, 0.42)],
    [11.2, 0, 0, C.z - 9],
    [11.46, 0, 0, H.z + 2.4],
    ...GATE.flatMap((g, i) => {
      const z = PLACE.gates[i].z;
      return [
        [g.in, 0, 0, z + 18.5],
        [g.hold, 0, 0, z + 16.3],
        [g.out, 0, 0, z + 13.4],
        [g.pass, 0, 0, z],
      ];
    }),
    [17.3, 0, 0, W.z + back * 2.1],
    [17.75, 0, 0, W.z + back * 1.18],
    [18.2, -0.8, 0.1, W.z + near * 1.04],
    [18.75, -1.3, 0.2, W.z + near],
    [19.6, -2.1, 0.45, W.z + near * 1.01],
    [19.95, -0.3, 0.1, W.z + back],
    [20.35, 1.3, 0.15, W.z + near * 1.03],
    [20.85, 1.7, 0.25, W.z + near],
    [21.7, 2.4, -0.2, W.z + near * 1.01],
    [22.05, 0.3, 0.1, W.z + back],
    [22.45, -1.2, 0.05, W.z + near * 1.03],
    [22.95, -1.5, 0.2, W.z + near],
    [23.8, -2.0, 0.4, W.z + near * 1.02],
    [24.25, -0.6, 0.1, W.z + near * 1.12],
    [24.7, 0, 0, W.z + 5],
    ...FIGURE.flatMap((f, i) => {
      const z = PLACE.figure[i].z + figD;
      const side = i % 2 ? 1 : -1;
      return [
        [f.in + 0.02, side * 1.6, 0.5, z + 1.6],
        [f.hold, side * 0.7, 0.1, z],
        [f.out, side * -0.2, -0.25, z - 0.9],
      ];
    }),
    [END + 0.63, -2.4, -0.6, B.z + endD * 1.16],
    [END + 1.38, -0.5, 0.2, B.z + endD * 1.03],
    [END + 2.28, 0, 0.35, B.z + endD],
  ]);

  const at = curve([
    [0, 0, 0.1, 0],
    [0.45, 0, 0.1, 0],
    [1.05, ox * 0.5, mix(0.1, oy, 0.6), -0.5],
    [1.6, ox, oy, -9],
    [1.85, ox * 0.9, oy, -14],
    [2.25, A.x, A.y, A.z],
    [2.75, A.x, A.y, A.z],
    [7.2, A.x, A.y, A.z],
    [7.75, -1, 0.2, C.z],
    [8.35, 0, 0, C.z],
    [10.4, 0, 0, C.z],
    [10.85, 0, 0, C.z - 20],
    [11.2, 0, 0, C.z - 40],
    [11.46, 0, 0, H.z - 20],
    ...GATE.flatMap((g, i) => {
      const z = PLACE.gates[i].z;
      return [
        [g.in, 0, 0, z - 4],
        [g.hold, 0, 0, z - 6],
        [g.out, 0, 0, z - 9],
        [g.pass, 0, 0, z - 24],
      ];
    }),
    [17.3, 0, 0, W.z],
    [18.2, 0.1, 0, W.z],
    [19.6, -0.1, 0, W.z],
    [19.95, 0, 0, W.z],
    [20.85, 0.1, 0, W.z],
    [22.05, 0, 0, W.z],
    [24.25, 0, 0, W.z],
    [24.7, 0, 0, W.z - 12],
    ...FIGURE.flatMap((f, i) => {
      const z = PLACE.figure[i].z;
      return [[f.in + 0.02, 0, 0, z], [f.hold, 0, 0, z], [f.out, 0, 0, z - 2]];
    }),
    [END + 0.63, 0, 0, B.z],
    [END + 2.28, 0, 0, B.z],
  ]);

  const lens = curve([
    // time, fov, roll, shiftX, shiftY
    [0, heroFov, 0, 0, tall ? 0.17 : 0.05],
    [0.45, heroFov, 0, 0, tall ? 0.17 : 0.05],
    [1.3, heroFov + 5, 0.05, 0, 0],
    [1.7, heroFov + 14, 0.02, 0, 0],
    [2.3, heroFov + 8, -0.06, 0, 0],
    [2.9, 44, 0, 0, 0],
    [3.6, aboutFov + 5, tall ? -0.7 : 0.04, tall ? 0 : 0.18, tall ? 0.2 : 0],
    [4.4, aboutFov, tall ? -1.32 : 0.03, tall ? 0 : 0.25, tall ? 0.31 : 0.02],
    [6.6, aboutFov, tall ? -1.45 : -0.07, tall ? 0 : 0.25, tall ? 0.31 : 0.02],
    [7.25, aboutFov + 2, tall ? -1.2 : -0.04, tall ? 0 : 0.2, tall ? 0.25 : 0],
    [8.2, starFov, 0, 0, tall ? 0.07 : 0],
    [10.4, starFov, 0, 0, tall ? 0.07 : 0],
    [11.0, 58, 0, 0, 0],
    [11.5, 82, 0, 0, 0],
    ...GATE.flatMap((g, i) => {
      const s = i % 2 ? -1 : 1;
      return [
        [g.in + 0.05, gateFov, 0.02 * s, 0, 0],
        [g.hold, gateFov - 3, 0, 0, 0],
        [g.out, gateFov, -0.03 * s, 0, 0],
        [g.pass + 0.2, 84, -0.22 * s, 0, 0],
      ];
    }),
    [17.6, 52, 0, 0, 0],
    [18.2, wallFov, 0, 0, 0],
    [24.25, wallFov, 0, 0, 0],
    [24.75, 56, 0, tall ? 0 : 0.12, tall ? 0.1 : 0],
    [25.3, figFov, 0, tall ? 0 : 0.27, tall ? 0.34 : 0.02],
    [END + 0.03, figFov, 0, tall ? 0 : 0.27, tall ? 0.34 : 0.02],
    [END + 0.68, endFov + 8, 0, tall ? 0 : 0.3, tall ? 0.3 : 0],
    [END + 1.38, endFov, 0, tall ? 0 : 0.42, tall ? 0.47 : 0.02],
    [END + 2.28, endFov, 0, tall ? 0 : 0.42, tall ? 0.47 : 0.02],
  ]);

  const focus = curve([
    [0, D], [0.6, D * 0.95], [1.4, 9], [2.2, 11], [2.8, 8.4], [3.7, aboutD * 0.7], [4.4, aboutD * 0.93], [7.2, aboutD * 0.9],
    [8.3, starD], [10.4, starD], [11, 30], [12.1, 18], [17.2, 24], [18.2, near], [24.4, near], [25.2, figD], [END + 0.08, figD], [END + 1.28, endD - 1.5], [END + 2.28, endD - 1.5],
  ]);
  const spin = curve([[0, 0], [2.7, 0.9], [4.4, 2.6], [7.3, 6.6], [8.6, 8.6], [11.5, 11], [END + 0.08, -2.2], [END + 1.48, 0], [END + 2.28, 0.25]]);
  const iris = curve([
    [0, 0.42], [1.4, 0.5], [2.3, 0.42], [3.0, 0.94], [3.7, 0.86], [4.7, 0.3], [5.7, 0.86], [6.7, 0.22], [7.4, 0.7], [10.2, 0.6], [11.2, 1], [17, 1],
    [END + 0.48, 0.02], [END + 1.48, 0.66], [END + 2.28, 0.72],
  ]);

  const p: Pose = {
    eye: [], at: [], fov: 35, roll: 0, shiftX: 0, shiftY: 0, parallax: 1, focus: 10, bokeh: 0, fog: 0, bloom: 0.2, shafts: 0, exposure: 1, rush: 1,
    envTurn: 0, nameOn: true, nameOpen: 0, floor: 1, objectOn: true, objectAt: new Vector3(), objectReveal: 1, explode: 0, spin: 0, tilt: 1, iris: 0.5,
    core: 1, gaze: 1, ringOut: [0, 0, 0], lensOut: [0, 0, 0], strips: 5, cellsOut: 0, cellsLeave: 0, links: 0, helix: 0, tunnel: 0, bendX: 0, bendY: 0,
    tilesOn: 0, tilesForm: 0, wallPower: 0, scatter: 0, show: 0, swap: 0, lens: -1, lensAlong: 0, worldP: [0, 0, 0], swarmOn: 0, swarmFrom: 0, swarmTo: 1, swarmMix: 0,
    swarmFromAt: new Vector3(), swarmToAt: new Vector3(), carry: 0, dust: 1,
  };
  const l: number[] = [], f1: number[] = [];

  return {
    D, cover, wallFov, near,
    pose(T: number): Pose {
      eye(T, p.eye);
      at(T, p.at);
      lens(T, l);
      [p.fov, p.roll, p.shiftX, p.shiftY] = l;
      p.focus = focus(T, f1)[0];
      p.spin = spin(T, f1)[0];
      p.iris = iris(T, f1)[0];

      const end = T > END - 0.72;
      const flash = window4(T, 11.12, 11.42, 11.44, 11.85);
      p.parallax = mix(1, 0.25, window4(T, 1.1, 1.5, 2.2, 2.9)) * mix(1, 0.45, window4(T, 10.9, 11.4, 17, 18));
      p.bokeh = tall
        ? 0.3
        : 0.34 - 0.26 * window4(T, 10.6, 11.4, 17.4, 18.2) - 0.34 * window4(T, 17.7, 18.2, 24.2, 24.9) * 0.76 + 0.2 * window4(T, 1.0, 1.6, 2.0, 2.6);
      p.rush = 1 - 0.75 * GATE.reduce((s, g) => Math.max(s, window4(T, g.in - 0.08, g.in + 0.12, g.out, g.out + 0.16)), 0);
      p.envTurn = T * 0.42;
      if (T > END - 0.72) p.envTurn = mix(p.envTurn, 4 * Math.PI, soft(seg(T, END - 0.7, END + 1.2))); // the finale is lit like the opening

      // --- the name
      p.nameOn = T < 2.55;
      p.nameOpen = glide(seg(T, 0.42, 1.55));
      p.floor = end ? soft(seg(T, END + 0.58, END + 1.58)) : 1 - soft(seg(T, 1.55, 2.2));

      // --- the object
      p.objectOn = T < 17.12 || T > END + 0.03;
      if (end) p.objectAt.copy(B);
      else {
        p.objectAt.copy(A).lerp(H, glide(seg(T, 7.05, 8.3)));
        // step back while the constellation is up, so the hub never crowds the labels
        p.objectAt.z -= (tall ? 46 : 14) * window4(T, 7.6, 8.5, 10.2, 11.0, glide);
      }
      p.objectReveal = end ? soft(seg(T, END + 0.73, END + 1.53)) : 1;
      p.explode = end ? 0 : glide(seg(T, 3.05, 4.5)) * (1 - glide(seg(T, 7.0, 8.2)));
      p.tilt = end ? soft(seg(T, END + 1.18, END + 2.28)) : 1 - 0.85 * window4(T, 1.9, 2.7, 7.6, 8.6);
      if (T > 10.4 && !end) p.tilt = mix(p.tilt, 0, soft(seg(T, 10.4, 11)));
      p.core = 1 - 0.55 * window4(T, 1.9, 2.6, 3.0, 3.6) - 0.45 * window4(T, 7.6, 8.4, 10.1, 10.9) + launch(seg(T, 10.9, 11.42)) * 5;
      if (T > 11.52 && !end) p.core = 0;
      if (end) p.core = 0.72 * soft(seg(T, END + 0.48, END + 1.48));
      p.gaze = end ? soft(seg(T, END + 0.88, END + 1.68)) : 1 - soft(seg(T, 2.4, 3.1)) + soft(seg(T, 8.2, 8.9)) * (1 - soft(seg(T, 10.4, 10.8)));
      for (let i = 0; i < 3; i++) {
        p.ringOut[i] = end ? 0 : glide(seg(T, 10.55 + i * 0.1, 11.4 + i * 0.12));
        p.lensOut[i] = end ? 0 : glide(seg(T, 7.35 + i * 0.12, 8.35 + i * 0.12));
      }
      p.strips = (end ? 3.2 : 4.6) - 3 * window4(T, 1.8, 2.5, 3.0, 3.6) - 2.4 * window4(T, 7.8, 8.6, 10.2, 11) + 3 * GATE.reduce((s, g) => Math.max(s, window4(T, g.in - 0.3, g.hold, g.pass, g.pass + 0.2)), 0);

      // --- the constellation
      p.cellsOut = end ? 0 : seg(T, 7.1, 8.55);
      p.cellsLeave = end ? 0 : seg(T, 10.55, 11.5);
      p.links = window4(T, 8.35, 9.0, 10.45, 10.8);
      p.helix = curveHelix(T);

      // --- the tunnel, then the wall
      p.tunnel = window4(T, 11.05, 11.6, 17.35, 17.95);
      const bend = window4(T, 11.6, 12.4, 16.3, 17.1);
      p.bendX = Math.sin((T - 11.2) * 1.75) * 1.05 * bend;
      p.bendY = Math.cos((T - 11.2) * 1.31) * 0.62 * bend;
      p.tilesOn = window4(T, 11.05, 11.6, 24.75, 25.12);
      p.tilesForm = seg(T, 16.95, 18.15);
      p.wallPower = window4(T, 17.7, 18.3, 24.35, 24.95);
      p.scatter = land(seg(T, 24.15, 25.1));
      const s1 = seg(T, SHOW[0].out + 0.03, SHOW[1].in + 0.32), s2 = seg(T, SHOW[1].out + 0.03, SHOW[2].in + 0.32);
      p.show = s2 > 0 ? 1 : 0;
      p.swap = soft(s2 > 0 ? s2 : s1);
      p.lens = T > 17.12 && T < 18.45 ? 0 : p.swap > 0.001 && p.swap < 0.999 ? p.show + 1 : -1;
      p.lensAlong = p.lens === 0 ? seg(T, 17.12, 18.45) : p.swap;
      SHOW.forEach((s, i) => (p.worldP[i] = seg(T, s.in - 0.35, s.out + 0.4)));

      // --- the particles
      p.carry = 0;
      if (T < 25.6) {
        [p.swarmFrom, p.swarmTo] = [2, 3];
        p.swarmMix = seg(T, 24.3, 25.32);
        p.swarmFromAt.copy(W);
        p.swarmToAt.copy(PLACE.figure[0]);
        p.carry = 1;
      } else if (T < END) {
        const i = clamp(FIGURE.findIndex((f, j) => T < (FIGURE[j + 1]?.in ?? END) + 0.33 && f), 0, 3);
        [p.swarmFrom, p.swarmTo] = [3 + i, 4 + i];
        p.swarmMix = seg(T, FIGURE[i].out, FIGURE[i + 1].in + 0.32);
        p.swarmFromAt.copy(PLACE.figure[i]);
        p.swarmToAt.copy(PLACE.figure[i + 1]);
      } else {
        [p.swarmFrom, p.swarmTo] = [7, 1];
        p.swarmMix = seg(T, END + 0.02, END + 1.28);
        p.swarmFromAt.copy(PLACE.figure[4]);
        p.swarmToAt.copy(B);
      }
      p.swarmOn = window4(T, 24.25, 24.6, END + 1.23, END + 1.78);

      // --- air and light
      p.dust = 1 + 1.1 * p.tunnel - 0.75 * window4(T, 17.8, 18.4, 24.2, 24.8);
      p.fog = 0.05 - 0.012 * window4(T, 1.8, 2.5, 3.2, 4.0) + 0.045 * p.tunnel + 0.12 * flash - 0.04 * window4(T, 17.8, 18.4, 24.2, 24.9) - 0.022 * window4(T, 4, 4.8, 10, 11);
      p.bloom = 0.2 + 0.05 * p.tunnel + 0.55 * flash;
      p.shafts = 0.3 * (1 - soft(seg(T, 2.5, 3.4))) + 0.16 * window4(T, 8, 9, 10.8, 11.4) + 0.12 * window4(T, 3.4, 4.4, 7, 8) + (end ? 0.26 * soft(seg(T, END + 0.88, END + 1.88)) : 0);
      p.exposure = 1 + 1.7 * flash - 0.38 * window4(T, 1.15, 1.55, 1.8, 2.2);
      return p;
    },
  };
}

const helixTurn = curve([[7.4, -2.2], [8.4, 0.2], [10.5, 5.6], [11.2, 7.2]]);
const h1: number[] = [];
const curveHelix = (T: number) => helixTurn(T, h1)[0];

export type Film = ReturnType<typeof makeFilm>;
