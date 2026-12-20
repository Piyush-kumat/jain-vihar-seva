import { toast } from 'sonner';
import { AlertIcon, CheckIcon, CloseIcon } from '../components/icons';

const STATUS_TOAST_ID = 'console-status';

export function notifySuccess(message: string): void {
  toast.custom(
    id => (
      <div
        role="status"
        className="flex w-full max-w-full items-center gap-2.5 rounded-xl border border-green/25 bg-white px-3.5 py-3 text-[12.5px] font-semibold text-ink shadow-[0_18px_40px_-18px_rgba(31,31,31,0.35)] sm:w-[356px]"
      >
        <span
          className="grid size-6 shrink-0 place-items-center rounded-full bg-green-bg text-green"
          aria-hidden="true"
        >
          <CheckIcon className="size-3.5" />
        </span>
        <span className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">{message}</span>
        <button
          type="button"
          onClick={() => toast.dismiss(id)}
          aria-label="Dismiss notification"
          className="btn-press grid size-7 shrink-0 place-items-center rounded-lg text-faint hover:bg-cream-light hover:text-ink"
        >
          <CloseIcon className="size-3.5" />
        </button>
      </div>
    ),
    {
      id: STATUS_TOAST_ID,
      duration: 5000,
    },
  );
}

export function notifyError(message: string): void {
  toast.custom(
    id => (
      <div
        role="alert"
        className="flex w-full max-w-full items-center gap-2.5 rounded-xl border border-red/25 bg-white px-3.5 py-3 text-[12.5px] font-semibold text-ink shadow-[0_18px_40px_-18px_rgba(31,31,31,0.35)] sm:w-[356px]"
      >
        <span
          className="grid size-6 shrink-0 place-items-center rounded-full bg-red-bg text-red"
          aria-hidden="true"
        >
          <AlertIcon className="size-3.5" />
        </span>
        <span className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">{message}</span>
        <button
          type="button"
          onClick={() => toast.dismiss(id)}
          aria-label="Dismiss notification"
          className="btn-press grid size-7 shrink-0 place-items-center rounded-lg text-faint hover:bg-cream-light hover:text-ink"
        >
          <CloseIcon className="size-3.5" />
        </button>
      </div>
    ),
    {
      id: STATUS_TOAST_ID,
      duration: 6000,
    },
  );
}

export function dismissNotifications(): void {
  toast.dismiss();
}
