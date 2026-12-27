/** Drawn to match the type: square corners, one stroke weight. */
export const Arrow = ({ turn = 0 }: { turn?: number }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" style={turn ? { transform: `rotate(${turn}deg)` } : undefined}>
    <path d="M4 12h15M12.5 5.5 19 12l-6.5 6.5" />
  </svg>
);
export const Cross = () => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d="m5 5 14 14M19 5 5 19" />
  </svg>
);
