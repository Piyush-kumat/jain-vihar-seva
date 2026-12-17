export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sunset text-white shadow-[0_8px_18px_-10px_rgba(204,58,5,0.9)]">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden="true">
          <path d="M12 3.5c2.1 2.3 2.7 4.9 1.7 7.1" />
          <path d="M12 10.6C9.8 8.2 7.1 7.3 4 8.4c.9 3 3.2 5 6.1 5.2" />
          <path d="M12 10.6c2.2-2.4 4.9-3.3 8-2.2-.9 3-3.2 5-6.1 5.2" />
          <path d="M4.6 16.4c4.8 3 10 3 14.8 0" />
        </svg>
      </span>
      <span className="leading-tight">
        <span className="block font-display text-[15px] font-bold tracking-tight text-ink">Vihar Hub</span>
        {!compact && <span className="block text-[11px] font-medium text-faint">Admin companion</span>}
      </span>
    </div>
  );
}
