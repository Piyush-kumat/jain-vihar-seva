import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { api, ApiError } from '../api/client';
import type { User, Vihar } from '../api/schemas';
import { preparePhotoDataUrl } from '../lib/image';
import {
  formatDates,
  formatSadhuSummary,
  formatSadhviSummary,
  formatStartSlot,
  routeOf,
  statusOf,
  type Participant,
} from '../lib/vihars';
import StatusPill from './StatusPill';
import {
  CloseIcon,
  DownloadIcon,
  LockIcon,
  PhotoIcon,
  TrashIcon,
  UploadIcon,
  UserMinusIcon,
  UsersIcon,
} from './icons';

type Props = {
  token: string;
  vihar: Vihar;
  participants: Participant[];
  totalCount: number;
  currentUser: User;
  canManage: boolean;
  busy: boolean;
  error: string | null;
  photoBusy: boolean;
  photoError: string | null;
  onClose: () => void;
  onRemove: (userId: string, userName: string) => void;
  onWithdraw: () => void;
  onUploadPhoto: (dataUrl: string) => void;
  onRemovePhoto: () => void;
  onClearErrors: () => void;
  onSessionExpired: () => void;
};

type TabId = 'sevaks' | 'photo';

type ConfirmAction =
  | { type: 'remove'; userId: string }
  | { type: 'withdraw' }
  | { type: 'remove-photo' }
  | null;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function downloadNameFor(title: string, mime: string | null): string {
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'vihar';
  return `${slug}-group-photo.${ext}`;
}

export default function ParticipantsDialog({
  token,
  vihar,
  participants,
  totalCount,
  currentUser,
  canManage,
  busy,
  error,
  photoBusy,
  photoError,
  onClose,
  onRemove,
  onWithdraw,
  onUploadPhoto,
  onRemovePhoto,
  onClearErrors,
  onSessionExpired,
}: Props) {
  const [activeTab, setActiveTab] = useState<TabId>('sevaks');
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [localPhotoError, setLocalPhotoError] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoMime, setPhotoMime] = useState<string | null>(null);
  const [photoLoadError, setPhotoLoadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [opener] = useState<HTMLElement | null>(() =>
    typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  const panelRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wasBusyRef = useRef(false);
  const activeViharIdRef = useRef(vihar.id);
  const mountedRef = useRef(true);

  const status = statusOf(vihar);
  const isCompleted = status === 'completed';
  const anyBusy = busy || photoBusy || preparingPhoto;
  const hasPhoto = Boolean(vihar.photoVersion);
  const sadhuSummary = formatSadhuSummary(vihar);
  const sadhviSummary = formatSadhviSummary(vihar);
  const startSlot = formatStartSlot(vihar.startSlot);

  useEffect(() => {
    activeViharIdRef.current = vihar.id;
    setActiveTab('sevaks');
    setConfirmAction(null);
    setLocalPhotoError(null);
    setPhotoLoadError(null);
    setIsDragging(false);
  }, [vihar.id]);

  useEffect(() => {
    mountedRef.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    return () => {
      mountedRef.current = false;
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus();
    };
  }, [opener]);

  useEffect(() => {
    const mutationBusy = busy || photoBusy;
    if (wasBusyRef.current && !mutationBusy) {
      setConfirmAction(null);
    }
    wasBusyRef.current = mutationBusy;
  }, [busy, photoBusy]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !anyBusy) {
        onClose();
        return;
      }
      if (event.key === 'Tab' && panelRef.current) {
        const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          node => node.getClientRects().length > 0,
        );
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || active === panelRef.current || !panelRef.current.contains(active))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (active === last || !panelRef.current.contains(active))) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [anyBusy, onClose]);

  useEffect(() => {
    if (activeTab !== 'photo' || !vihar.photoVersion) {
      setPhotoLoading(false);
      setPhotoUrl(null);
      setPhotoMime(null);
      setPhotoLoadError(null);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    let createdUrl: string | null = null;

    setPhotoLoading(true);
    setPhotoLoadError(null);

    api
      .fetchViharPhoto(token, vihar.id, vihar.photoVersion, controller.signal)
      .then(blob => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setPhotoUrl(createdUrl);
        setPhotoMime(blob.type || 'image/jpeg');
        setPhotoLoading(false);
      })
      .catch(err => {
        if (cancelled || controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          onSessionExpired();
          return;
        }
        setPhotoUrl(null);
        setPhotoMime(null);
        setPhotoLoadError(err instanceof ApiError ? err.message : 'Could not load the group photo.');
        setPhotoLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [activeTab, token, vihar.id, vihar.photoVersion, onSessionExpired]);

  const handlePhotoFile = useCallback(
    async (file: Blob) => {
      if (!canManage || photoBusy || preparingPhoto) return;
      const targetViharId = vihar.id;
      setConfirmAction(null);
      setLocalPhotoError(null);
      onClearErrors();
      setPreparingPhoto(true);
      try {
        const dataUrl = await preparePhotoDataUrl(file);
        if (!mountedRef.current || activeViharIdRef.current !== targetViharId) return;
        onUploadPhoto(dataUrl);
      } catch (err) {
        if (!mountedRef.current || activeViharIdRef.current !== targetViharId) return;
        setLocalPhotoError(err instanceof Error ? err.message : 'Could not prepare that photo.');
      } finally {
        if (mountedRef.current) setPreparingPhoto(false);
      }
    },
    [canManage, photoBusy, preparingPhoto, vihar.id, onClearErrors, onUploadPhoto],
  );

  useEffect(() => {
    if (activeTab !== 'photo' || !canManage) return;
    const onPaste = (event: ClipboardEvent) => {
      if (photoBusy || preparingPhoto) return;
      const items = Array.from(event.clipboardData?.items ?? []);
      const fileItems = items.filter(item => item.kind === 'file');
      const imageItem = fileItems.find(item => item.type.startsWith('image/'));
      let file: File | null = imageItem?.getAsFile() ?? null;
      if (!file) {
        const files = Array.from(event.clipboardData?.files ?? []);
        file = files.find(candidate => candidate.type.startsWith('image/')) ?? files[0] ?? fileItems[0]?.getAsFile() ?? null;
      }
      if (!file) return;
      event.preventDefault();
      void handlePhotoFile(file);
    };
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('paste', onPaste);
    };
  }, [activeTab, canManage, photoBusy, preparingPhoto, handlePhotoFile]);

  const switchTab = (next: TabId) => {
    if (next === activeTab) return;
    setActiveTab(next);
    setConfirmAction(null);
    setLocalPhotoError(null);
    setIsDragging(false);
    onClearErrors();
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void handlePhotoFile(file);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!photoBusy && !preparingPhoto) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (photoBusy || preparingPhoto) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) void handlePhotoFile(file);
  };

  const activePhotoError = localPhotoError ?? photoError ?? photoLoadError;
  const photoActionBusy = photoBusy || preparingPhoto;
  const isConfirmingPhotoRemove = canManage && hasPhoto && confirmAction?.type === 'remove-photo';

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overscroll-contain bg-ink/45 p-4 backdrop-blur-sm"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !anyBusy) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="participants-title"
        className="dialog-panel flex max-h-[calc(100dvh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl focus:outline-none"
      >
        <div className="h-1 shrink-0 bg-sunset" />

        <div className="shrink-0 border-b border-line/70 px-5 pt-4 pb-3 sm:px-6">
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
              disabled={anyBusy}
              className="grid size-11 shrink-0 place-items-center rounded-lg border border-line bg-white text-muted transition hover:border-brand/30 hover:text-ink disabled:opacity-60 sm:size-8"
            >
              <CloseIcon className="size-4" />
            </button>
          </div>

          {(sadhuSummary || sadhviSummary) && (
            <div className="mt-2 space-y-1">
              {sadhuSummary && (
                <p className="break-words text-xs font-medium text-muted">
                  <span className="font-semibold text-ink">Sadhu Ji:</span> {sadhuSummary}
                </p>
              )}
              {sadhviSummary && (
                <p className="break-words text-xs font-medium text-muted">
                  <span className="font-semibold text-ink">Sadhvi Ji:</span> {sadhviSummary}
                </p>
              )}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
            <StatusPill status={status} />
            <span className="inline-flex items-center gap-1 rounded-full border border-line/70 bg-cream-light px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink">
              <UsersIcon className="size-3.5 text-brand-deep" />
              {totalCount} {totalCount === 1 ? 'sevak' : 'sevaks'}
            </span>
            <span className="text-[11.5px] text-faint">{formatDates(vihar)}</span>
            {startSlot && (
              <span className="inline-flex items-center rounded-full border border-brand/20 bg-cream-deep/75 px-2.5 py-0.5 text-[10.5px] font-semibold leading-tight text-brand-deep">
                {startSlot}
              </span>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Vihar details"
            className="mt-3.5 grid grid-cols-2 gap-1 rounded-xl border border-line/80 bg-cream-light p-1"
          >
            <button
              type="button"
              role="tab"
              id="participants-tab-sevaks"
              aria-selected={activeTab === 'sevaks'}
              aria-controls="participants-panel-sevaks"
              onClick={() => switchTab('sevaks')}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:min-h-8 ${
                activeTab === 'sevaks'
                  ? 'bg-white text-ink shadow-sm ring-1 ring-line/80'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <UsersIcon className="size-3.5 shrink-0" />
              <span>Sevaks ({totalCount})</span>
            </button>
            <button
              type="button"
              role="tab"
              id="participants-tab-photo"
              aria-selected={activeTab === 'photo'}
              aria-controls="participants-panel-photo"
              onClick={() => switchTab('photo')}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:min-h-8 ${
                activeTab === 'photo'
                  ? 'bg-white text-ink shadow-sm ring-1 ring-line/80'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <PhotoIcon className="size-3.5 shrink-0" />
              <span>Group photo</span>
              {hasPhoto && (
                <>
                  <span className="size-2 shrink-0 rounded-full bg-green" aria-hidden="true" />
                  <span className="sr-only"> (uploaded)</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-5 py-4 sm:px-6">
          {activeTab === 'sevaks' ? (
            <div role="tabpanel" id="participants-panel-sevaks" aria-labelledby="participants-tab-sevaks">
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
                              className="min-h-11 shrink-0 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-red transition hover:border-red/25 hover:bg-red-bg disabled:opacity-60 sm:min-h-8 sm:px-2.5"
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
                              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-red transition hover:border-red/25 hover:bg-red-bg disabled:opacity-60 sm:min-h-8 sm:px-2.5"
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
                                className="min-h-10 rounded-lg border border-line bg-white px-3 py-1 text-xs font-semibold text-muted transition hover:bg-cream-light disabled:opacity-60 sm:min-h-8 sm:px-2.5"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={onWithdraw}
                                className="min-h-10 rounded-lg bg-red px-3 py-1 text-xs font-semibold text-white transition hover:bg-[#8c2508] disabled:opacity-60 sm:min-h-8 sm:px-2.5"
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
                                className="min-h-10 rounded-lg border border-line bg-white px-3 py-1 text-xs font-semibold text-muted transition hover:bg-cream-light disabled:opacity-60 sm:min-h-8 sm:px-2.5"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onRemove(participant.user.id, participant.user.name)}
                                className="min-h-10 rounded-lg bg-red px-3 py-1 text-xs font-semibold text-white transition hover:bg-[#8c2508] disabled:opacity-60 sm:min-h-8 sm:px-2.5"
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
          ) : (
            <div
              role="tabpanel"
              id="participants-panel-photo"
              aria-labelledby="participants-tab-photo"
              className="space-y-4"
            >
              {activePhotoError && (
                <p role="alert" className="rounded-lg bg-red-bg px-3 py-2 text-xs font-medium text-red">
                  {activePhotoError}
                </p>
              )}

              {hasPhoto ? (
                <div className="overflow-hidden rounded-xl border border-line/80 bg-cream-light/50 p-3">
                  {photoLoading && !photoUrl ? (
                    <div className="skeleton h-48 w-full rounded-lg" aria-label="Loading group photo" />
                  ) : photoUrl ? (
                    <img
                      src={photoUrl}
                      alt={`Group photo for ${vihar.title}`}
                      className="max-h-64 w-full rounded-lg bg-white object-contain"
                    />
                  ) : (
                    <div className="flex h-36 flex-col items-center justify-center rounded-lg border border-dashed border-line bg-white px-4 text-center">
                      <PhotoIcon className="size-6 text-faint" />
                      <p className="mt-2 text-xs text-muted">Preview unavailable right now.</p>
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    {photoUrl ? (
                      <a
                        href={photoUrl}
                        download={downloadNameFor(vihar.title, photoMime)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-brand/30 hover:text-brand-deep sm:min-h-9"
                      >
                        <DownloadIcon className="size-3.5" />
                        <span>Download photo</span>
                      </a>
                    ) : (
                      <span />
                    )}

                    {canManage && !isConfirmingPhotoRemove && (
                      <button
                        type="button"
                        disabled={photoActionBusy}
                        onClick={() => setConfirmAction({ type: 'remove-photo' })}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-red transition hover:border-red/25 hover:bg-red-bg disabled:opacity-60 sm:min-h-9"
                      >
                        <TrashIcon className="size-3.5" />
                        <span>Remove photo</span>
                      </button>
                    )}
                  </div>

                  {isConfirmingPhotoRemove && (
                    <div className="mt-3 rounded-lg border border-red/20 bg-red-bg/60 p-3">
                      <p className="text-xs leading-relaxed text-ink">
                        Remove the group photo for <span className="font-semibold">{vihar.title}</span>?
                      </p>
                      <div className="mt-2.5 flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          disabled={photoActionBusy}
                          onClick={() => setConfirmAction(null)}
                          className="min-h-10 rounded-lg border border-line bg-white px-3 py-1 text-xs font-semibold text-muted transition hover:bg-cream-light disabled:opacity-60 sm:min-h-8 sm:px-2.5"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={photoActionBusy}
                          onClick={onRemovePhoto}
                          className="min-h-10 rounded-lg bg-red px-3 py-1 text-xs font-semibold text-white transition hover:bg-[#8c2508] disabled:opacity-60 sm:min-h-8 sm:px-2.5"
                        >
                          {photoBusy ? 'Removing…' : 'Confirm remove photo'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : !canManage ? (
                <div className="rounded-xl border border-dashed border-line bg-cream-light/50 px-4 py-10 text-center">
                  <PhotoIcon className="mx-auto size-7 text-faint" />
                  <p className="mt-2 font-display text-sm font-semibold text-ink">No group photo uploaded yet.</p>
                  <p className="mt-1 text-xs text-faint">
                    When an admin uploads a group photo for this Vihar, it will appear here.
                  </p>
                </div>
              ) : null}

              {canManage && (
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`rounded-xl border-2 border-dashed p-5 text-center transition ${
                    isDragging
                      ? 'border-brand bg-cream-deep/60'
                      : 'border-line bg-cream-light/40 hover:border-brand/40'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-label="Choose group photo"
                    disabled={photoActionBusy}
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <span className="mx-auto grid size-10 place-items-center rounded-full bg-cream-deep text-brand-deep">
                    <UploadIcon className="size-5" />
                  </span>
                  <p className="mt-3 text-sm font-semibold text-ink">
                    {hasPhoto ? 'Replace group photo' : 'Upload a group photo'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Choose an image or press Ctrl+V / Cmd+V to paste a photo
                  </p>
                  <p className="mt-1 text-[11px] text-faint">
                    Drag &amp; drop supported · JPEG, PNG or WebP · resized automatically
                  </p>
                  <button
                    type="button"
                    disabled={photoActionBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-deep px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-ink disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-9"
                  >
                    <UploadIcon className="size-3.5" />
                    <span>
                      {preparingPhoto
                        ? 'Preparing photo…'
                        : photoBusy
                          ? 'Uploading…'
                          : hasPhoto
                            ? 'Replace photo'
                            : 'Choose photo'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
