import { Dialog } from '@base-ui/react/dialog';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Vihar } from '../api/schemas';
import { AlertIcon } from './icons';

type Props = {
  open: boolean;
  vihar: Vihar | null;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function DeleteDialog({ open, vihar, busy, error, onCancel, onConfirm }: Props) {
  const [phrase, setPhrase] = useState('');
  const [cachedVihar, setCachedVihar] = useState<Vihar | null>(vihar);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (vihar) setCachedVihar(vihar);
  }, [vihar]);

  useEffect(() => {
    if (open) setPhrase('');
  }, [open, vihar?.id]);

  const activeVihar = vihar ?? cachedVihar;
  if (!activeVihar) return null;

  const confirmed = phrase.trim().toUpperCase() === 'DELETE';

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (confirmed && !busy) onConfirm();
  };

  return (
    <Dialog.Root
      open={open}
      modal
      disablePointerDismissal={busy}
      onOpenChange={nextOpen => {
        if (!nextOpen && !busy) onCancel();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="dialog-backdrop fixed inset-0 z-50 bg-ink/45 backdrop-blur-sm" />
        <Dialog.Viewport className="dialog-viewport fixed inset-0 z-50 grid place-items-center overscroll-contain p-4">
          <Dialog.Popup
            initialFocus={inputRef}
            className="dialog-popup w-full max-w-md overflow-hidden rounded-2xl border border-line bg-white shadow-2xl focus:outline-none"
          >
            <div className="h-1 bg-sunset" />
            <form onSubmit={handleSubmit} className="p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-red-bg text-red">
                  <AlertIcon className="size-5" />
                </span>
                <div className="min-w-0">
                  <Dialog.Title className="font-display text-lg leading-snug text-ink">
                    Delete this Vihar?
                  </Dialog.Title>
                  <Dialog.Description className="mt-1 text-sm leading-relaxed text-muted [overflow-wrap:anywhere]">
                    <span className="font-semibold text-ink">{activeVihar.title}</span> and its
                    registrations, attendance and route will be removed permanently. This cannot be
                    undone.
                  </Dialog.Description>
                </div>
              </div>

              <label
                htmlFor="delete-confirm"
                className="mt-5 block text-[11px] font-bold uppercase tracking-[0.14em] text-faint"
              >
                Type DELETE to confirm
              </label>
              <input
                ref={inputRef}
                id="delete-confirm"
                value={phrase}
                onChange={event => setPhrase(event.target.value)}
                disabled={busy}
                autoComplete="off"
                spellCheck={false}
                className="field-input mt-2 min-h-11 font-mono uppercase tracking-[0.18em] sm:min-h-10"
                placeholder="DELETE"
              />

              {error && (
                <p
                  role="alert"
                  className="mt-3 rounded-lg bg-red-bg px-3 py-2 text-xs font-medium text-red [overflow-wrap:anywhere]"
                >
                  {error}
                </p>
              )}

              <div className="mt-5 flex justify-end gap-2">
                <Dialog.Close
                  type="button"
                  disabled={busy}
                  className="btn-press min-h-11 rounded-xl border border-line bg-white px-4 py-2 text-sm font-semibold text-muted hover:bg-cream-light disabled:opacity-60 sm:min-h-10 sm:px-3.5"
                >
                  Cancel
                </Dialog.Close>
                <button
                  type="submit"
                  disabled={!confirmed || busy}
                  className="btn-press min-h-11 rounded-xl bg-red px-4 py-2 text-sm font-semibold text-white hover:bg-[#8c2508] disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-10 sm:px-3.5"
                >
                  {busy ? 'Deleting…' : 'Delete Vihar'}
                </button>
              </div>
            </form>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
