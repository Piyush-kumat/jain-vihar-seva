import { useEffect, useRef, useState } from 'react';
import type { User, Vihar } from '../api/schemas';
import { formatDates, routeOf, statusOf, type Participant } from '../lib/vihars';
import StatusPill from './StatusPill';
import { CloseIcon, LockIcon, UserMinusIcon, UsersIcon } from './icons';

type Props = {
  vihar: Vihar;
  participants: Participant[];
  totalCount: number;
  currentUser: User;
  canManage: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onRemove: (userId: string, userName: string) => void;
  onWithdraw: () => void;
};

type ConfirmAction =
  | { type: 'remove'; userId: string }
  | { type: 'withdraw' }
  | null;

export default function ParticipantsDialog({
  vihar,
  participants,
  totalCount,
  currentUser,
  canManage,
  busy,
  error,
  onClose,
  onRemove,
  onWithdraw,
}: Props) {
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const wasBusyRef = useRef(false);

  const status = statusOf(vihar);
  const isCompleted = status === 'completed';

  useEffect(() => {
    setConfirmAction(null);
  }, [vihar.id]);

  useEffect(() => {
    if (wasBusyRef.current && !busy) {
      setConfirmAction(null);
    }
    wasBusyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [busy, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4 backdrop-blur-sm"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="participants-title"
        className="dialog-panel flex max-h-[calc(100dvh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl"
      >
        <div className="h-1 shrink-0 bg-sunset" />

        <div className="shrink-0 border-b border-line/70 px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow">Sevak roster</p>
              <h2 id="participants-title" className="mt-1 truncate font-display text-lg leading-snug text-ink">
                {vihar.title}
              </h2>
              <p className="mt-0.5 truncate text-xs text-faint">{routeOf(vihar)}</p>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              disabled={busy}
              className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-white text-muted transition hover:border-brand/30 hover:text-ink disabled:opacity-60"
            >
              <CloseIcon className="size-4" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
            <StatusPill status={status} />
            <span className="inline-flex items-center gap-1 rounded-full border border-line/70 bg-cream-light px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink">
              <UsersIcon className="size-3.5 text-brand-deep" />
              {totalCount} {totalCount === 1 ? 'sevak' : 'sevaks'}
            </span>
            <span className="text-[11.5px] text-faint">{formatDates(vihar)}</span>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 sm:px-6">
          {error && (
            <p role="alert" className="mb-3 rounded-lg bg-red-bg px-3 py-2 text-xs font-medium text-red">
              {error}
            </p>
          )}

          {isCompleted && (
            <p className="mb-3 flex items-center gap-2 rounded-xl border border-line/80 bg-cream-light px-3 py-2 text-xs font-medium text-muted">
              <LockIcon className="size-3.5 shrink-0 text-faint" />
              <span>This Vihar has ended. Its roster is read-only.</span>
            </p>
          )}

          {!canManage && totalCount > participants.length && (
            <p className="mb-3 rounded-xl border border-line/80 bg-cream-light px-3 py-2 text-xs text-muted">
              Only Super Admins and State Admins can view and manage the full roster of {totalCount}{' '}
              {totalCount === 1 ? 'sevak' : 'sevaks'}.
            </p>
          )}

          {participants.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-cream-light/50 px-4 py-8 text-center">
              <p className="font-display text-sm font-semibold text-ink">No sevaks to display</p>
              <p className="mt-1 text-xs text-faint">
                {!canManage && totalCount > 0
                  ? 'You are not registered for this Vihar.'
                  : 'Registered sevaks for this Vihar will appear here.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line/60 overflow-hidden rounded-xl border border-line/80 bg-white">
              {participants.map(participant => {
                const isSelf = participant.user.id === currentUser.id;
                const canWithdrawSelf = !isCompleted && !participant.isOrganiser && isSelf && !participant.hasVerifiedAttendance;
                const canRemoveMember = !isCompleted && !participant.isOrganiser && !isSelf && canManage;
                const isConfirmingSelf = canWithdrawSelf && confirmAction?.type === 'withdraw';
                const isConfirmingRemove =
                  canRemoveMember && confirmAction?.type === 'remove' && confirmAction.userId === participant.user.id;
                const meta = [participant.user.city, participant.user.mobile, participant.user.role]
                  .filter((value): value is string => Boolean(value))
                  .join(' · ');

                return (
                  <li key={participant.user.id} className="px-3.5 py-3 sm:px-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-ink">
                            {participant.user.name}
                          </span>
                          {participant.isOrganiser && (
                            <span className="rounded-full bg-cream-deep px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-brand-deep">
                              Organiser
                            </span>
                          )}
                          {isSelf && (
                            <span className="rounded-full bg-ink/8 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-ink">
                              You
                            </span>
                          )}
                          {participant.hasVerifiedAttendance ? (
                            <span className="rounded-full bg-green-bg px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-green">
                              Verified
                            </span>
                          ) : participant.hasCheckIn ? (
                            <span className="rounded-full bg-cream-deep px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-brand-deep">
                              Checked in
                            </span>
                          ) : null}
                        </div>
                        {meta && <p className="mt-1 break-words text-xs text-faint">{meta}</p>}
                      </div>

                      {canWithdrawSelf && !isConfirmingSelf && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmAction({ type: 'withdraw' })}
                          className="shrink-0 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-red transition hover:border-red/25 hover:bg-red-bg disabled:opacity-60"
                        >
                          Withdraw
                        </button>
                      )}

                      {canRemoveMember && !isConfirmingRemove && (
                        <button
                          type="button"
                          aria-label={`Remove ${participant.user.name}`}
                          disabled={busy}
                          onClick={() => setConfirmAction({ type: 'remove', userId: participant.user.id })}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-red transition hover:border-red/25 hover:bg-red-bg disabled:opacity-60"
                        >
                          <UserMinusIcon className="size-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    {isConfirmingSelf && (
                      <div className="mt-2.5 rounded-lg border border-red/20 bg-red-bg/60 p-2.5">
                        <p className="text-xs leading-relaxed text-ink">
                          Withdraw your registration from <span className="font-semibold">{vihar.title}</span>?
                        </p>
                        <div className="mt-2 flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmAction(null)}
                            className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-muted transition hover:bg-cream-light disabled:opacity-60"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={onWithdraw}
                            className="rounded-lg bg-red px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-[#8c2508] disabled:opacity-60"
                          >
                            {busy ? 'Withdrawing…' : 'Confirm withdraw'}
                          </button>
                        </div>
                      </div>
                    )}

                    {isConfirmingRemove && (
                      <div className="mt-2.5 rounded-lg border border-red/20 bg-red-bg/60 p-2.5">
                        <p className="text-xs leading-relaxed text-ink">
                          Remove <span className="font-semibold">{participant.user.name}</span>? Any check-ins for
                          this Vihar will also be removed.
                        </p>
                        <div className="mt-2 flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmAction(null)}
                            className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-muted transition hover:bg-cream-light disabled:opacity-60"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onRemove(participant.user.id, participant.user.name)}
                            className="rounded-lg bg-red px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-[#8c2508] disabled:opacity-60"
                          >
                            {busy ? 'Removing…' : 'Confirm remove'}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
