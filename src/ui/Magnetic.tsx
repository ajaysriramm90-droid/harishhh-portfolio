import { type ReactNode, useEffect, useRef } from 'react';

interface Props {
  children: ReactNode;
  className?: string;
  /** Pixels of extra reach around the element. */
  reach?: number;
  strength?: number;
}

/** Leans toward the pointer. The content inside leans a little further, which gives it depth. */
export function Magnetic({ children, className = '', reach = 46, strength = 0.32 }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let x = 0, y = 0, tx = 0, ty = 0, raf = 0, box: DOMRect | null = null, seen = 0;
    const run = () => {
      x += (tx - x) * 0.16;
      y += (ty - y) * 0.16;
      el.style.setProperty('--mx', `${x.toFixed(2)}px`);
      el.style.setProperty('--my', `${y.toFixed(2)}px`);
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.05 ? requestAnimationFrame(run) : 0;
    };
    const move = (e: PointerEvent) => {
      // measuring every element on every move is wasteful; a stale box is fine for a few frames
      if (!box || e.timeStamp - seen > 140) {
        const r = el.getBoundingClientRect();
        box = new DOMRect(r.x - x, r.y - y, r.width, r.height);
        seen = e.timeStamp;
      }
      const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      const inside = Math.abs(e.clientX - cx) < box.width / 2 + reach && Math.abs(e.clientY - cy) < box.height / 2 + reach;
      const nx = inside ? (e.clientX - cx) * strength : 0, ny = inside ? (e.clientY - cy) * strength : 0;
      if (nx === tx && ny === ty) return;
      tx = nx;
      ty = ny;
      if (!raf) raf = requestAnimationFrame(run);
    };
    addEventListener('pointermove', move, { passive: true });
    return () => {
      removeEventListener('pointermove', move);
      cancelAnimationFrame(raf);
    };
  }, [reach, strength]);
  return (
    <span ref={ref} className={`magnetic ${className}`}>
      {children}
    </span>
  );
}
