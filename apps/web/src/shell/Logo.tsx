/** The waystone glyph: a standing stone carved with a guiding rune. */
export function WaystoneGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path
        d="M16 2.5 25 9.5 22.5 29.5H9.5L7 9.5Z"
        fill="url(#ws-stone)"
        stroke="var(--color-arcane)"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M16 7.5v17M12 12l4 3.2 4-3.2M12 18.5l4 3.2 4-3.2"
        stroke="var(--color-ember-ink)"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id="ws-stone" x1="16" y1="2" x2="16" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2a2f63" />
          <stop offset="1" stopColor="#151938" />
        </linearGradient>
      </defs>
    </svg>
  );
}
