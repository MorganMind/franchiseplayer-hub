type Props = {
  positionLabel?: string;
  className?: string;
};

export function PlayerSilhouette({ positionLabel, className = "" }: Props) {
  return (
    <div
      className={`relative aspect-[4/5] overflow-hidden rounded-[14px] border border-[var(--fp-border-gold)] bg-[radial-gradient(120%_90%_at_50%_10%,#4a3f2e,#1a150e_72%)] ${className}`}
    >
      {positionLabel ? (
        <span className="absolute left-2.5 top-2.5 z-10 rounded-[5px] bg-[var(--fp-grad-gold)] px-2 py-0.5 font-mono text-[9px] font-extrabold uppercase tracking-[0.1em] text-[#100d06]">
          {positionLabel}
        </span>
      ) : null}
      <svg
        viewBox="0 0 100 120"
        className="absolute bottom-0 left-1/2 w-[78%] -translate-x-1/2"
        aria-hidden
      >
        <circle cx="50" cy="42" r="26" fill="rgba(245,231,184,0.42)" />
        <path
          d="M6 120 C6 84 28 66 50 66 C72 66 94 84 94 120 Z"
          fill="rgba(245,231,184,0.42)"
        />
      </svg>
    </div>
  );
}