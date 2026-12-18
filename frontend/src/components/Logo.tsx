interface LogoProps {
  size?: number;
  className?: string;
}

function SquareC({ x, y, color }: { x: number; y: number; color: string }) {
  const d = `M${x + 18} ${y} H${x} V${y + 20.7} H${x + 18}`;
  return (
    <>
      <path d={d} fill="none" stroke="var(--surface)" strokeWidth="7.6" />
      <path d={d} fill="none" stroke={color} strokeWidth="4.3" />
    </>
  );
}

export function Logo({ size = 36, className }: LogoProps) {
  return (
    <svg
      width={size}
      height={size * 1.1}
      viewBox="0 0 200 220"
      role="img"
      aria-label="CredenClear"
      className={className}
    >
      <path
        d="M20 20 L60 44 L100 20 L140 44 L180 20 V140 L100 204 L20 140 Z"
        fill="none"
        stroke="var(--accent-ink)"
        strokeWidth="9"
        strokeLinejoin="round"
      />
      <path
        d="M34 46 L60 62 L100 38 L140 62 L166 46 V133 L100 186 L34 133 Z"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <SquareC x={124} y={76} color="var(--accent-ink)" />
      <SquareC x={133.9} y={84.1} color="var(--ink)" />
    </svg>
  );
}
