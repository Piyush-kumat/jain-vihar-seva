import type { User, Vihar } from '../api/schemas';
import type { Participant } from '../lib/vihars';
import { LockIcon, UserMinusIcon } from './icons';

export type RosterConfirmAction = { type: 'remove'; userId: string } | { type: 'withdraw' } | null;

type Props = {
  vihar: Vihar;
  participants: Participant[];
  totalCount: number;
  currentUser: User;
  canManage: boolean;
  isCompleted: boolean;
  busy: boolean;
  error: string | null;
  confirmAction: RosterConfirmAction;
  onSetConfirmAction: (action: RosterConfirmAction) => void;
  onRemove: (userId: string, userName: string) => void;
  onWithdraw: () => void;
};

export default function SevaksTab({
  vihar,
  participants,
  totalCount,
  currentUser,
  canManage,
  isCompleted,
  busy,
  error,
  confirmAction,
  onSetConfirmAction,
  onRemove,
  onWithdraw,
}: Props) {
  return (
    <div>
      {error && (
        <p
          role="alert"
          className="mb-3 rounded-lg bg-red-bg px-3 py-2 text-xs font-medium text-red [overflow-wrap:anywhere]"
        >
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
            const canWithdrawSelf =
              !isCompleted && !participant.isOrganiser && isSelf && !participant.hasVerifiedAttendance;
            const canRemoveMember = !isCompleted && !participant.isOrganiser && !isSelf && canManage;
            const isConfirmingSelf = canWithdrawSelf && confirmAction?.type === 'withdraw';
            const isConfirmingRemove =
              canRemoveMember &&
              confirmAction?.type === 'remove' &&
              confirmAction.userId === participant.user.id;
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
                        <span className="shrink-0 rounded-full bg-cream-deep px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-brand-deep">
                          Organiser
                        </span>
                      )}
                      {isSelf && (
                        <span className="shrink-0 rounded-full bg-ink/8 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-ink">
                          You
                        </span>
                      )}
                      {participant.hasVerifiedAttendance ? (
                        <span className="shrink-0 rounded-full bg-green-bg px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-green">
                          Verified
                        </span>
                      ) : participant.hasCheckIn ? (
                        <span className="shrink-0 rounded-full bg-cream-deep px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-brand-deep">
                          Checked in
                        </span>
                      ) : null}
                    </div>
                    {meta && (
                      <p className="mt-1 text-xs text-faint [overflow-wrap:anywhere]">{meta}</p>
                    )}
                  </div>

                  {canWithdrawSelf && !isConfirmingSelf && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSetConfirmAction({ type: 'withdraw' })}
                      className="btn-press min-h-11 shrink-0 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-red hover:border-red/25 hover:bg-red-bg disabled:opacity-60 sm:min-h-8 sm:px-2.5"
                    >
                      Withdraw
                    </button>
                  )}

                  {canRemoveMember && !isConfirmingRemove && (
                    <button
                      type="button"
                      aria-label={`Remove ${participant.user.name}`}
                      disabled={busy}
                      onClick={() => onSetConfirmAction({ type: 'remove', userId: participant.user.id })}
                      className="btn-press inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-red hover:border-red/25 hover:bg-red-bg disabled:opacity-60 sm:min-h-8 sm:px-2.5"
                    >
                      <UserMinusIcon className="size-3.5 shrink-0" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                {isConfirmingSelf && (
                  <div className="mt-2.5 rounded-lg border border-red/20 bg-red-bg/60 p-2.5">
                    <p className="text-xs leading-relaxed text-ink [overflow-wrap:anywhere]">
                      Withdraw your registration from <span className="font-semibold">{vihar.title}</span>?
                    </p>
                    <div className="mt-2 flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onSetConfirmAction(null)}
                        className="btn-press min-h-10 rounded-lg border border-line bg-white px-3 py-1 text-xs font-semibold text-muted hover:bg-cream-light disabled:opacity-60 sm:min-h-8 sm:px-2.5"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={onWithdraw}
                        className="btn-press min-h-10 rounded-lg bg-red px-3 py-1 text-xs font-semibold text-white hover:bg-[#8c2508] disabled:opacity-60 sm:min-h-8 sm:px-2.5"
                      >
                        {busy ? 'Withdrawing…' : 'Confirm withdraw'}
                      </button>
                    </div>
                  </div>
                )}

                {isConfirmingRemove && (
                  <div className="mt-2.5 rounded-lg border border-red/20 bg-red-bg/60 p-2.5">
                    <p className="text-xs leading-relaxed text-ink [overflow-wrap:anywhere]">
                      Remove <span className="font-semibold">{participant.user.name}</span>? Any check-ins for
                      this Vihar will also be removed.
                    </p>
                    <div className="mt-2 flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onSetConfirmAction(null)}
                        className="btn-press min-h-10 rounded-lg border border-line bg-white px-3 py-1 text-xs font-semibold text-muted hover:bg-cream-light disabled:opacity-60 sm:min-h-8 sm:px-2.5"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRemove(participant.user.id, participant.user.name)}
                        className="btn-press min-h-10 rounded-lg bg-red px-3 py-1 text-xs font-semibold text-white hover:bg-[#8c2508] disabled:opacity-60 sm:min-h-8 sm:px-2.5"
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
  );
}
