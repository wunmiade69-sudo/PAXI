interface PaxiLogoProps {
  /** Rendered pixel size (width & height) of the logo mark. */
  size?: number;
  /** Optional soft glow behind the mark. */
  glow?: boolean;
  className?: string;
}

/**
 * PAXI brand mark: the panda-in-hexagon badge.
 * Uses the shared brand asset so every screen references the same logo.
 */
export default function PaxiLogo({ size = 64, glow = false, className }: PaxiLogoProps) {
  return (
    <div
      className={`relative inline-flex items-center justify-center ${className ?? ''}`}
      style={{ width: size, height: size }}
    >
      {glow && (
        <div
          className="absolute inset-0 rounded-full bg-accent/25 blur-2xl"
          aria-hidden="true"
        />
      )}
      <img
        src="/brand/paxi-logo.png"
        alt="PAXI Wallet"
        width={size}
        height={size}
        className="relative z-10 h-full w-full rounded-[28%] object-cover drop-shadow-[0_0_18px_rgba(245,166,35,0.25)]"
      />
    </div>
  );
}
