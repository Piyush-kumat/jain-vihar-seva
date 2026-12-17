import { useEffect, useState } from 'react';
import type { Vihar } from '../api/schemas';
import { AlertIcon } from './icons';

type Props = {
  vihar: Vihar;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function DeleteDialog({ vihar, busy, error, onCancel, onConfirm }: Props) {
  const [phrase, setPhrase] = useState('');
  const confirmed = phrase.trim().toUpperCase() === 'DELETE';

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [busy, onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4 backdrop-blur-sm"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-title"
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
              <p className="mt-1 text-sm leading-relaxed text-muted">
                <span className="font-semibold text-ink">{vihar.title}</span> and its registrations,
                attendance and route will be removed permanently. This cannot be undone.
              </p>
            </div>
          </div>

          <label
            htmlFor="delete-confirm"
            className="mt-5 block text-[10.5px] font-bold uppercase tracking-[0.14em] text-faint"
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
            className="field-input mt-2 font-mono uppercase tracking-[0.18em]"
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
              className="rounded-xl border border-line bg-white px-3.5 py-2 text-sm font-semibold text-muted transition hover:bg-cream-light disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={!confirmed || busy}
              className="rounded-xl bg-red px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-[#8c2508] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? 'Deleting…' : 'Delete Vihar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
