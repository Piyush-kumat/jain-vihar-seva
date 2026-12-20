import { Dialog } from '@base-ui/react/dialog';
import { Tabs } from '@base-ui/react/tabs';
import { useEffect, useRef, useState } from 'react';
import type { User, Vihar } from '../api/schemas';
import {
  canReopenVihar,
  formatDates,
  formatSadhuSummary,
  formatSadhviSummary,
  formatStartSlot,
  routeOf,
  statusOf,
  type Participant,
} from '../lib/vihars';
import GroupPhotoTab from './GroupPhotoTab';
import SevaksTab, { type RosterConfirmAction } from './SevaksTab';
import StatusPill from './StatusPill';
import { CheckIcon, CloseIcon, LinkIcon, PhotoIcon, ReopenIcon, UsersIcon } from './icons';

type Props = {
  open: boolean;
  token: string;
  vihar: Vihar | null;
  participants: Participant[];
  totalCount: number;
  currentUser: User;
  canManage: boolean;
  busy: boolean;
  error: string | null;
  photoBusy: boolean;
  photoError: string | null;
  completeBusy: boolean;
  onClose: () => void;
  onRemove: (userId: string, userName: string) => void;
  onWithdraw: () => void;
  onUploadPhoto: (dataUrl: string) => void;
  onRemovePhoto: () => void;
  onCopyShareLink: (vihar: Vihar) => void;
  onToggleComplete: (vihar: Vihar, completed: boolean) => void;
  onClearErrors: () => void;
  onSessionExpired: () => void;
};

type TabId = 'sevaks' | 'photo';

type ConfirmAction = RosterConfirmAction | { type: 'remove-photo' };

type CachedSnapshot = {
  vihar: Vihar;
  participants: Participant[];
  totalCount: number;
};

export default function ParticipantsDialog({
  open,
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
  completeBusy,
  onClose,
  onRemove,
  onWithdraw,
  onUploadPhoto,
  onRemovePhoto,
  onCopyShareLink,
  onToggleComplete,
  onClearErrors,
  onSessionExpired,
}: Props) {
  const [activeTab, setActiveTab] = useState<TabId>('sevaks');
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [cached, setCached] = useState<CachedSnapshot | null>(() =>
    vihar ? { vihar, participants, totalCount } : null,
  );
  const wasBusyRef = useRef(false);

  useEffect(() => {
    if (vihar) {
      setCached({ vihar, participants, totalCount });
    }
  }, [vihar, participants, totalCount]);

  useEffect(() => {
    if (open) {
      setActiveTab('sevaks');
      setConfirmAction(null);
      setPreparingPhoto(false);
    }
  }, [open, vihar?.id]);

  useEffect(() => {
    const mutationBusy = busy || photoBusy;
    if (wasBusyRef.current && !mutationBusy) {
      setConfirmAction(null);
    }
    wasBusyRef.current = mutationBusy;
  }, [busy, photoBusy]);

  const activeVihar = vihar ?? cached?.vihar ?? null;
  if (!activeVihar) return null;

  const activeParticipants = vihar ? participants : (cached?.participants ?? []);
  const activeTotalCount = vihar ? totalCount : (cached?.totalCount ?? 0);

  const status = statusOf(activeVihar);
  const isCompleted = status === 'completed';
  const canReopen = canReopenVihar(activeVihar);
  const anyBusy = busy || photoBusy || preparingPhoto || completeBusy;
  const hasPhoto = Boolean(activeVihar.photoVersion);
  const sadhuSummary = formatSadhuSummary(activeVihar);
  const sadhviSummary = formatSadhviSummary(activeVihar);
  const startSlot = formatStartSlot(activeVihar.startSlot);

  const switchTab = (next: TabId) => {
    if (next === activeTab) return;
    setActiveTab(next);
    setConfirmAction(null);
    onClearErrors();
  };

  const rosterConfirmAction: RosterConfirmAction =
    confirmAction && confirmAction.type !== 'remove-photo' ? confirmAction : null;

  return (
    <Dialog.Root
      open={open}
      modal
      disablePointerDismissal={anyBusy}
      onOpenChange={nextOpen => {
        if (!nextOpen && !anyBusy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="dialog-backdrop fixed inset-0 z-50 bg-ink/45 backdrop-blur-sm" />
        <Dialog.Viewport className="dialog-viewport fixed inset-0 z-50 grid place-items-center overscroll-contain p-4">
          <Dialog.Popup className="dialog-popup flex max-h-[calc(100dvh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl focus:outline-none">
            <div className="h-1 shrink-0 bg-sunset" />

            <div className="shrink-0 px-5 pt-4 pb-3 sm:px-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="eyebrow">Sevak roster</p>
                  <Dialog.Title className="mt-1 truncate font-display text-lg leading-snug text-ink">
                    {activeVihar.title}
                  </Dialog.Title>
                  <p className="mt-0.5 truncate text-xs text-faint">{routeOf(activeVihar)}</p>
                </div>
                <Dialog.Close
                  type="button"
                  aria-label="Close"
                  disabled={anyBusy}
                  className="btn-press grid size-11 shrink-0 place-items-center rounded-lg border border-line bg-white text-muted hover:border-brand/30 hover:text-ink disabled:opacity-60 sm:size-8"
                >
                  <CloseIcon className="size-4" />
                </Dialog.Close>
              </div>

              {(sadhuSummary || sadhviSummary) && (
                <div className="mt-2 space-y-1">
                  {sadhuSummary && (
                    <p className="text-xs font-medium text-muted [overflow-wrap:anywhere]">
                      <span className="font-semibold text-ink">Sadhu Ji:</span> {sadhuSummary}
                    </p>
                  )}
                  {sadhviSummary && (
                    <p className="text-xs font-medium text-muted [overflow-wrap:anywhere]">
                      <span className="font-semibold text-ink">Sadhvi Ji:</span> {sadhviSummary}
                    </p>
                  )}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
                <StatusPill status={status} />
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line/70 bg-cream-light px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink">
                  <UsersIcon className="size-3.5 shrink-0 text-brand-deep" />
                  {activeTotalCount} {activeTotalCount === 1 ? 'sevak' : 'sevaks'}
                </span>
                <span className="text-[11.5px] text-faint">{formatDates(activeVihar)}</span>
                {startSlot && (
                  <span className="inline-flex shrink-0 items-center rounded-full border border-brand/20 bg-cream-deep/75 px-2.5 py-0.5 text-[10.5px] font-semibold leading-tight text-brand-deep">
                    {startSlot}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-label={`Copy Share Link for ${activeVihar.title}`}
                  onClick={() => onCopyShareLink(activeVihar)}
                  className="btn-press inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-muted hover:border-brand/30 hover:text-brand-deep sm:min-h-8 sm:px-2.5"
                >
                  <LinkIcon className="size-3.5 shrink-0" />
                  <span>Copy Share Link</span>
                </button>
                {canManage && !isCompleted && (
                  <button
                    type="button"
                    disabled={anyBusy}
                    aria-label={`Mark Done: ${activeVihar.title}`}
                    onClick={() => onToggleComplete(activeVihar, true)}
                    className="btn-press inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-green/30 bg-green-bg/60 px-3 py-1.5 text-xs font-semibold text-green hover:border-green/50 hover:bg-green-bg disabled:opacity-60 sm:min-h-8 sm:px-2.5"
                  >
                    <CheckIcon className="size-3.5 shrink-0" />
                    <span>{completeBusy ? 'Saving…' : 'Mark Done'}</span>
                  </button>
                )}
                {canManage && isCompleted && canReopen && (
                  <button
                    type="button"
                    disabled={anyBusy}
                    aria-label={`Reopen ${activeVihar.title}`}
                    onClick={() => onToggleComplete(activeVihar, false)}
                    className="btn-press inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-brand/25 bg-cream-light px-3 py-1.5 text-xs font-semibold text-brand-deep hover:border-brand/40 hover:bg-cream-deep disabled:opacity-60 sm:min-h-8 sm:px-2.5"
                  >
                    <ReopenIcon className="size-3.5 shrink-0" />
                    <span>{completeBusy ? 'Saving…' : 'Reopen'}</span>
                  </button>
                )}
              </div>
            </div>

            <Tabs.Root
              value={activeTab}
              onValueChange={next => {
                if (next === 'sevaks' || next === 'photo') switchTab(next);
              }}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="shrink-0 border-b border-line/70 px-5 pb-3 sm:px-6">
                <Tabs.List
                  activateOnFocus
                  aria-label="Vihar details"
                  className="grid grid-cols-2 gap-1 rounded-xl border border-line/80 bg-cream-light p-1"
                >
                  <Tabs.Tab
                    value="sevaks"
                    className="btn-press inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold tabular-nums text-muted hover:text-ink aria-selected:bg-white aria-selected:text-ink aria-selected:shadow-sm aria-selected:ring-1 aria-selected:ring-line/80 sm:min-h-8"
                  >
                    <UsersIcon className="size-3.5 shrink-0" />
                    <span>Sevaks ({activeTotalCount})</span>
                  </Tabs.Tab>
                  <Tabs.Tab
                    value="photo"
                    className="btn-press inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-muted hover:text-ink aria-selected:bg-white aria-selected:text-ink aria-selected:shadow-sm aria-selected:ring-1 aria-selected:ring-line/80 sm:min-h-8"
                  >
                    <PhotoIcon className="size-3.5 shrink-0" />
                    <span>Group photo</span>
                    {hasPhoto && (
                      <>
                        <span className="size-2 shrink-0 rounded-full bg-green" aria-hidden="true" />
                        <span className="sr-only"> (uploaded)</span>
                      </>
                    )}
                  </Tabs.Tab>
                </Tabs.List>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-5 py-4 sm:px-6">
                <Tabs.Panel value="sevaks" className="focus:outline-none">
                  <SevaksTab
                    vihar={activeVihar}
                    participants={activeParticipants}
                    totalCount={activeTotalCount}
                    currentUser={currentUser}
                    canManage={canManage}
                    isCompleted={isCompleted}
                    busy={busy}
                    error={error}
                    confirmAction={rosterConfirmAction}
                    onSetConfirmAction={setConfirmAction}
                    onRemove={onRemove}
                    onWithdraw={onWithdraw}
                  />
                </Tabs.Panel>
                <Tabs.Panel value="photo" className="focus:outline-none">
                  <GroupPhotoTab
                    token={token}
                    vihar={activeVihar}
                    isActive={open && activeTab === 'photo'}
                    canManage={canManage}
                    photoBusy={photoBusy}
                    photoError={photoError}
                    confirmRemovePhoto={confirmAction?.type === 'remove-photo'}
                    onSetConfirmRemovePhoto={confirming =>
                      setConfirmAction(confirming ? { type: 'remove-photo' } : null)
                    }
                    onPreparingChange={setPreparingPhoto}
                    onUploadPhoto={onUploadPhoto}
                    onRemovePhoto={onRemovePhoto}
                    onClearErrors={onClearErrors}
                    onSessionExpired={onSessionExpired}
                  />
                </Tabs.Panel>
              </div>
            </Tabs.Root>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
