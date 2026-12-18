interface LogoProps {
  size?: number;
  className?: string;
}

/** The CredenClear shield. The artwork lives in /public/logo-icon.png (transparent, made for dark backgrounds). */
export function Logo({ size = 36, className }: LogoProps) {
  return (
    <img
      src="/logo-icon.png"
      width={size}
      height={size}
      alt="CredenClear"
      className={`object-contain ${className ?? ""}`}
    />
  );
}
