type Props = {
  name: string;
  className?: string;
};

export function Monogram({ name, className = "" }: Props) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`
      : (parts[0]?.slice(0, 2) ?? "?");
  return (
    <div
      className={`flex items-center justify-center rounded-lg border border-[var(--fp-border-gold)] bg-[var(--fp-panel-elevated)] font-mono text-sm font-semibold uppercase tracking-wide text-[var(--fp-gold-bright)] ${className}`}
      aria-hidden
    >
      {initials}
    </div>
  );
}