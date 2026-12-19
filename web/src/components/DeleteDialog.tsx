import { useEffect, useRef, useState } from 'react';
import type { Vihar } from '../api/schemas';
import { AlertIcon } from './icons';

type Props = {
  vihar: Vihar;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function DeleteDialog({ vihar, busy, error, onCancel, onConfirm }: Props) {
  const [phrase, setPhrase] = useState('');
  const [opener] = useState<HTMLElement | null>(() =>
    typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null
  );
  const confirmed = phrase.trim().toUpperCase() === 'DELETE';
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus();
    };
  }, [opener]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onCancel();
        return;
      }
      if (event.key === 'Tab' && panelRef.current) {
        const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [busy, onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overscroll-contain bg-ink/45 p-4 backdrop-blur-sm"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        aria-describedby="delete-description"
        className="dialog-panel w-full max-w-md overflow-hidden rounded-2xl border border-line bg-white shadow-2xl"
      >
        <div className="h-1 bg-sunset" />
        <div className="p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-red-bg text-red">
              <AlertIcon className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 id="delete-title" className="font-display text-lg leading-snug text-ink">
                Delete this Vihar?
              </h2>
              <p id="delete-description" className="mt-1 text-sm leading-relaxed text-muted">
                <span className="font-semibold text-ink">{vihar.title}</span> and its registrations,
                attendance and route will be removed permanently. This cannot be undone.
              </p>
            </div>
          </div>

          <label
            htmlFor="delete-confirm"
            className="mt-5 block text-[11px] font-bold uppercase tracking-[0.14em] text-faint"
          >
            Type DELETE to confirm
          </label>
          <input
            id="delete-confirm"
            autoFocus
            value={phrase}
            onChange={event => setPhrase(event.target.value)}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
            className="field-input mt-2 min-h-11 font-mono uppercase tracking-[0.18em] sm:min-h-10"
            placeholder="DELETE"
          />

          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-red-bg px-3 py-2 text-xs font-medium text-red">
              {error}
            </p>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="min-h-11 rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold text-muted transition hover:bg-cream-light disabled:opacity-60 sm:min-h-10 sm:px-3.5"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={!confirmed || busy}
              className="min-h-11 rounded-xl bg-red px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#8c2508] disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-10 sm:px-3.5"
            >
              {busy ? 'Deleting…' : 'Delete Vihar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
