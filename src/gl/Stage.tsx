import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PerspectiveCamera } from 'three';
import { engine } from '../film/engine';
import { detectQuality, type Quality } from '../film/quality';
import { Production } from './Production';

interface Props {
  onProgress: (p: number) => void;
  onReady: (production: Production) => void;
  onFail: () => void;
}

/** Mounts the production in React Three Fiber and hands it one frame per engine tick. */
function Show({ quality, dpr, onProgress, onReady, onFail }: Props & { quality: Quality; dpr: number }) {
  const { gl, scene, camera, size, advance } = useThree();
  const production = useMemo(() => new Production(gl, scene, camera as PerspectiveCamera, quality), [gl, scene, camera, quality]);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (import.meta.env.DEV) (window as unknown as { __film?: (p: Production) => void }).__film?.(production);
    production.build(size.width, size.height, onProgress).then(() => onReady(production), (e) => {
      console.error(e);
      onFail();
    });
    let clock = 0;
    engine.setDraw(() => advance((clock += engine.dt)));
  }, [production, advance, onProgress, onReady, onFail, size]);

  // resizing clears the canvas, so draw again before the browser paints
  useLayoutEffect(() => {
    production.setSize(size.width, size.height, dpr);
    production.frame(0.0001);
  }, [production, size, dpr]);
  useFrame(() => production.frame(engine.dt), 1);
  return <primitive object={production.root} />;
}

export default function Stage(props: Props) {
  const quality = useMemo(detectQuality, []);
  const top = Math.min(quality.dpr, typeof devicePixelRatio === 'number' ? Math.max(1, devicePixelRatio) : 1);
  const [dpr, setDpr] = useState(top);
  return (
    <Canvas
      className="stage"
      frameloop="never"
      flat
      shadows="percentage"
      dpr={dpr}
      gl={{ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }}
      camera={{ fov: 35, near: 0.12, far: 760 }}
      resize={{ scroll: false, debounce: { scroll: 0, resize: 120 } }}
      aria-hidden="true"
      tabIndex={-1}
    >
      {/* Give up resolution before giving up frames. */}
      <PerformanceMonitor
        ms={300}
        iterations={6}
        bounds={(hz) => (hz > 90 ? [58, 86] : [48, 57])}
        flipflops={4}
        onDecline={() => setDpr((d) => Math.max(quality.minDpr, +(d - 0.2).toFixed(2)))}
        onIncline={() => setDpr((d) => Math.min(top, +(d + 0.1).toFixed(2)))}
      />
      <Show quality={quality} dpr={dpr} {...props} />
    </Canvas>
  );
}
