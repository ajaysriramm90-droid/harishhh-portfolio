/**
 * Three render tiers. The tier picks the ceiling; `Adaptive` in the Stage lowers resolution from there
 * if the device cannot hold its frame rate.
 */
export type TierName = 'high' | 'mid' | 'low';

export interface Quality {
  name: TierName;
  dpr: number;
  minDpr: number;
  /** Ceiling on pixels drawn per frame, whatever the size of the monitor. */
  pixels: number;
  msaa: number;
  dof: boolean;
  fogSteps: number;
  shaftSamples: number;
  bloomLevels: number;
  blurSamples: number;
  shadow: number;
  transmission: boolean;
  /** Side of the square data texture: particles = side². */
  swarm: number;
  dust: number;
  tiles: { wide: [number, number]; tall: [number, number] };
  worldScale: number;
  mirror: boolean;
}

export const TIERS: Record<TierName, Quality> = {
  high: {
    name: 'high', dpr: 1.75, minDpr: 1, pixels: 3.6e6, msaa: 4, dof: true, fogSteps: 14, shaftSamples: 40, bloomLevels: 6,
    blurSamples: 12, shadow: 2048, transmission: true, swarm: 256, dust: 5200,
    tiles: { wide: [56, 24], tall: [28, 44] }, worldScale: 1, mirror: true,
  },
  mid: {
    name: 'mid', dpr: 1.5, minDpr: 0.85, pixels: 2.2e6, msaa: 2, dof: true, fogSteps: 9, shaftSamples: 26, bloomLevels: 5,
    blurSamples: 8, shadow: 1024, transmission: true, swarm: 192, dust: 3200,
    tiles: { wide: [48, 20], tall: [24, 38] }, worldScale: 0.8, mirror: true,
  },
  low: {
    name: 'low', dpr: 1.35, minDpr: 0.75, pixels: 1.1e6, msaa: 0, dof: false, fogSteps: 6, shaftSamples: 16, bloomLevels: 5,
    blurSamples: 5, shadow: 0, transmission: false, swarm: 144, dust: 1500,
    tiles: { wide: [40, 18], tall: [20, 32] }, worldScale: 0.65, mirror: true,
  },
};

function gpuName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return '';
  }
}

export function detectQuality(): Quality {
  const forced = new URLSearchParams(location.search).get('q') as TierName | null;
  if (forced && forced in TIERS) return TIERS[forced];

  const touch = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const gpu = gpuName();

  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return TIERS.low;
  if (touch) {
    const strong = /apple|adreno \(tm\) [78]\d\d|mali-g7[1-9]\d|immortalis|xclipse/i.test(gpu);
    const tablet = Math.min(screen.width, screen.height) >= 744;
    return strong && tablet && memory >= 4 ? TIERS.mid : TIERS.low;
  }
  if (cores <= 4 || memory <= 4 || /intel(?!.*arc)|uhd|hd graphics|iris/i.test(gpu)) return TIERS.mid;
  return TIERS.high;
}
