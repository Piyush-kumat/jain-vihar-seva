import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api/client';
import { snapshotKey } from '../api/keys';
import type { Vihar } from '../api/schemas';
import {
  canManageParticipants,
  filterVihars,
  formatDates,
  formatSadhuSummary,
  formatSadhviSummary,
  formatStartSlot,
  participantCount,
  participantsFor,
  routeOf,
  statusOf,
  summarize,
  type StatusFilter,
} from '../lib/vihars';
import { useSession, type Session } from '../session';
import { Brand } from './Brand';
import DeleteDialog from './DeleteDialog';
import ParticipantsDialog from './ParticipantsDialog';
import StatusPill from './StatusPill';
import { AlertIcon, LockIcon, LogoutIcon, RefreshIcon, SearchIcon, TrashIcon, UsersIcon } from './icons';

function initials(name: string): string {
  const letters = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('');
  return letters || 'A';
}

function Stat({ label, value, hint, accent = false }: { label: string; value: number; hint: string; accent?: boolean }) {
  return (
    <div
      className={`rounded-2xl border p-3.5 sm:p-4 ${
        accent ? 'border-brand/25 bg-gradient-to-br from-white to-cream-deep' : 'border-line bg-white'
      }`}
    >
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-faint">{label}</p>
      <p className={`mt-2 font-display text-[26px] leading-none tabular-nums ${accent ? 'text-brand-deep' : 'text-ink'}`}>
        {value}
      </p>
      <p className="mt-1.5 text-[11.5px] text-faint">{hint}</p>
    </div>
  );
}

export default function Console({ session }: { session: Session }) {
  const { clear } = useSession();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [pendingDelete, setPendingDelete] = useState<Vihar | null>(null);
  const [activeRosterViharId, setActiveRosterViharId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const snapshotQuery = useQuery({
    queryKey: snapshotKey,
    queryFn: () => api.fetchState(session.token),
    refetchInterval: 30_000,
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 2,
  });

  const remove = useMutation({
    mutationFn: ({ id }: { id: string; title: string }) => api.deleteVihar(session.token, id),
    onSuccess: (data, variables) => {
      queryClient.setQueryData(snapshotKey, data);
      setPendingDelete(null);
      setActiveRosterViharId(current => (current === variables.id ? null : current));
      setNotice(`“${variables.title}” was deleted.`);
    },
  });

  const removeParticipant = useMutation({
    mutationFn: ({ viharId, userId }: { viharId: string; viharTitle: string; userId: string; userName: string }) =>
      api.removeParticipant(session.token, viharId, userId),
    onSuccess: (data, variables) => {
      queryClient.setQueryData(snapshotKey, data);
      setNotice(`“${variables.userName}” was removed from “${variables.viharTitle}”.`);
    },
  });

  const withdraw = useMutation({
    mutationFn: ({ viharId }: { viharId: string; viharTitle: string }) =>
      api.withdrawRegistration(session.token, viharId),
    onSuccess: (data, variables) => {
      queryClient.setQueryData(snapshotKey, data);
      setNotice(`You withdrew from “${variables.viharTitle}”.`);
    },
  });

  const uploadPhoto = useMutation({
    mutationFn: ({ viharId, dataUrl }: { viharId: string; viharTitle: string; dataUrl: string }) =>
      api.uploadViharPhoto(session.token, viharId, dataUrl),
    onSuccess: (data, variables) => {
      queryClient.setQueryData(snapshotKey, data);
      setNotice(`Group photo updated for “${variables.viharTitle}”.`);
    },
  });

  const removePhoto = useMutation({
    mutationFn: ({ viharId }: { viharId: string; viharTitle: string }) =>
      api.removeViharPhoto(session.token, viharId),
    onSuccess: (data, variables) => {
      queryClient.setQueryData(snapshotKey, data);
      setNotice(`Group photo removed from “${variables.viharTitle}”.`);
    },
  });

  const signOut = useMutation({
    mutationFn: () => api.logout(session.token),
    onSettled: () => {
      queryClient.clear();
      clear();
    },
  });

  const handleSessionExpired = useCallback(() => {
    queryClient.clear();
    clear();
  }, [queryClient, clear]);

  const expired =
    (snapshotQuery.error instanceof ApiError && snapshotQuery.error.status === 401) ||
    (remove.error instanceof ApiError && remove.error.status === 401) ||
    (removeParticipant.error instanceof ApiError && removeParticipant.error.status === 401) ||
    (withdraw.error instanceof ApiError && withdraw.error.status === 401) ||
    (uploadPhoto.error instanceof ApiError && uploadPhoto.error.status === 401) ||
    (removePhoto.error instanceof ApiError && removePhoto.error.status === 401);

  useEffect(() => {
    if (!expired) return;
    handleSessionExpired();
  }, [expired, handleSessionExpired]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const snapshot = snapshotQuery.data;
  const vihars = snapshot?.state.vihars ?? [];
  const registrations = snapshot?.state.registrations ?? [];
  const attendance = snapshot?.state.attendance ?? [];
  const users = snapshot?.state.users ?? [];
  const sanghs = snapshot?.state.sanghs ?? [];
  const user = users.find(candidate => candidate.id === snapshot?.currentUserId) ?? session.user;
  const isSuperAdmin = user.role === 'Super Admin';
  const canManage = canManageParticipants(user.role);

  const summary = useMemo(() => summarize(vihars, registrations), [vihars, registrations]);
  const visible = useMemo(() => filterVihars(vihars, { query, status }), [vihars, query, status]);

  const activeRosterVihar = useMemo(
    () => vihars.find(vihar => vihar.id === activeRosterViharId) ?? null,
    [vihars, activeRosterViharId],
  );

  const activeParticipants = useMemo(
    () => (activeRosterVihar ? participantsFor(activeRosterVihar, registrations, users, attendance) : []),
    [activeRosterVihar, registrations, users, attendance],
  );

  const queryError = snapshotQuery.error instanceof ApiError
    ? snapshotQuery.error.message
    : snapshotQuery.error
      ? 'Could not load Vihars.'
      : null;

  const deleteError = remove.error instanceof ApiError
    ? remove.error.message
    : remove.error
      ? 'Could not delete this Vihar.'
      : null;

  const rosterBusy = removeParticipant.isPending || withdraw.isPending;
  const rosterMutationError = removeParticipant.error ?? withdraw.error;
  const rosterError = rosterMutationError instanceof ApiError
    ? rosterMutationError.message
    : rosterMutationError
      ? 'Could not update participants.'
      : null;

  const photoBusy = uploadPhoto.isPending || removePhoto.isPending;
  const photoMutationError = uploadPhoto.error ?? removePhoto.error;
  const photoError = photoMutationError instanceof ApiError
    ? photoMutationError.message
    : photoMutationError
      ? 'Could not update the group photo.'
      : null;

  const resetRemoveParticipant = removeParticipant.reset;
  const resetWithdraw = withdraw.reset;
  const resetUploadPhoto = uploadPhoto.reset;
  const resetRemovePhoto = removePhoto.reset;

  const clearRosterErrors = useCallback(() => {
    resetRemoveParticipant();
    resetWithdraw();
    resetUploadPhoto();
    resetRemovePhoto();
  }, [resetRemoveParticipant, resetWithdraw, resetUploadPhoto, resetRemovePhoto]);

  const closeDialog = () => {
    if (remove.isPending) return;
    setPendingDelete(null);
    remove.reset();
  };

  const openRosterDialog = (viharId: string) => {
    clearRosterErrors();
    setActiveRosterViharId(viharId);
  };

  const closeRosterDialog = () => {
    if (rosterBusy || photoBusy) return;
    setActiveRosterViharId(null);
    clearRosterErrors();
  };

  const uploadPhotoMutate = uploadPhoto.mutate;
  const handleUploadPhoto = useCallback(
    (dataUrl: string) => {
      if (!activeRosterVihar) return;
      resetRemovePhoto();
      uploadPhotoMutate({
        viharId: activeRosterVihar.id,
        viharTitle: activeRosterVihar.title,
        dataUrl,
      });
    },
    [activeRosterVihar, resetRemovePhoto, uploadPhotoMutate],
  );

  return (
    <div className="min-h-[calc(100dvh-6px)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-line/70 bg-cream-light/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <Brand />
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-[13px] font-semibold leading-tight text-ink">{user.name}</p>
              <p className="text-[11px] text-faint">{user.role}</p>
            </div>
            <span
              className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-bold text-white"
              aria-hidden="true"
            >
              {initials(user.name)}
            </span>
            <button
              type="button"
              onClick={() => signOut.mutate()}
              disabled={signOut.isPending}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-[12px] font-semibold text-muted transition hover:border-brand/30 hover:text-brand-deep disabled:opacity-60 sm:min-h-9 sm:px-2.5 sm:text-[11.5px]"
            >
              <LogoutIcon className="size-3.5" />
              {signOut.isPending ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl px-4 pb-14 pt-6 sm:px-5 sm:pt-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Vihar control room</p>
            <h1 className="mt-1 text-balance font-display text-[28px] leading-tight tracking-tight text-ink sm:text-[32px]">
              Vihars
            </h1>
            <p className="mt-1 text-[12.5px] text-faint">
              Live from the existing Vihar Hub API · refreshes every 30 seconds
            </p>
          </div>
          <button
            type="button"
            onClick={() => void snapshotQuery.refetch()}
            disabled={snapshotQuery.isFetching}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-[12.5px] font-semibold text-muted shadow-sm transition hover:border-brand/30 hover:text-brand-deep disabled:opacity-60 sm:min-h-9 sm:px-3"
          >
            <RefreshIcon className={`size-3.5 ${snapshotQuery.isFetching ? 'motion-safe:animate-spin' : ''}`} />
            {snapshotQuery.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <Stat label="Total Vihars" value={summary.total} hint="approved and listed" />
          <Stat label="Active now" value={summary.active} hint="on yatra today" accent />
          <Stat label="Sevaks joined" value={summary.participants} hint="across all Vihars" />
          <Stat label="Sanghs" value={sanghs.length} hint="approved Sanghs" />
        </div>

        {notice && (
          <div
            role="status"
            className="mt-5 rounded-xl border border-green/20 bg-green-bg px-4 py-2.5 text-[12.5px] font-semibold text-green"
          >
            {notice}
          </div>
        )}

        <section className="mt-5 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_24px_60px_-46px_rgba(31,31,31,0.6)]">
          <div className="flex flex-col gap-3 border-b border-line/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-[15px] text-ink">Vihar directory</h2>
              <span
                aria-live="polite"
                className="rounded-full bg-cream-deep px-2 py-0.5 text-[11px] font-bold tabular-nums text-brand-deep"
              >
                {visible.length}
              </span>
              {snapshotQuery.isFetching && <span className="text-[11px] text-faint">syncing…</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-[170px] flex-1 sm:flex-none">
                <span className="sr-only">Search Vihars</span>
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint sm:left-2.5 sm:size-3.5" />
                <input
                  type="search"
                  autoComplete="off"
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  placeholder="Search Vihar or route"
                  className="field-input min-h-11 w-full py-0 pl-9 sm:h-9 sm:min-h-0 sm:w-56 sm:pl-8 sm:text-[12.5px]"
                />
              </label>
              <label className="relative">
                <span className="sr-only">Filter by status</span>
                <select
                  value={status}
                  onChange={event => setStatus(event.target.value as StatusFilter)}
                  className="field-input min-h-11 w-[148px] cursor-pointer py-0 pr-7 sm:h-9 sm:min-h-0 sm:w-[132px] sm:text-[12.5px]"
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="planned">Planned</option>
                  <option value="completed">Completed</option>
                </select>
              </label>
            </div>
          </div>

          {queryError && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-bg bg-red-bg px-4 py-2.5 text-[12px] font-medium text-red sm:px-5">
              <span className="flex items-center gap-2">
                <AlertIcon className="size-3.5 shrink-0" />
                {queryError}
              </span>
              <button
                type="button"
                onClick={() => void snapshotQuery.refetch()}
                className="rounded-md border border-red/25 px-2 py-1 text-[11px] font-bold uppercase tracking-wider transition hover:bg-white/50"
              >
                Retry
              </button>
            </div>
          )}

          {snapshotQuery.isPending ? (
            <div className="space-y-2 p-4 sm:p-5">
              {[0, 1, 2].map(index => (
                <div key={index} className="skeleton h-11 rounded-lg" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line/60 bg-cream-light/40 text-[9.5px] uppercase tracking-[0.14em] text-faint">
                    <th scope="col" className="px-4 py-2.5 font-bold sm:px-5">Vihar</th>
                    <th scope="col" className="hidden px-3 py-2.5 font-bold sm:table-cell sm:w-[168px] lg:w-[264px]">Dates</th>
                    <th scope="col" className="hidden px-3 py-2.5 font-bold sm:table-cell sm:w-[104px]">Status</th>
                    <th scope="col" className="hidden px-3 py-2.5 text-right font-bold sm:table-cell sm:w-[88px]">Sevaks</th>
                    <th scope="col" className="w-[68px] px-3 py-2.5 text-right font-bold sm:w-[128px] sm:px-5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {visible.map(vihar => {
                    const sadhuSummary = formatSadhuSummary(vihar);
                    const sadhviSummary = formatSadhviSummary(vihar);
                    const startSlot = formatStartSlot(vihar.startSlot);
                    const sevaks = participantCount(vihar, registrations);
                    return (
                      <tr key={vihar.id} className="align-middle transition-colors hover:bg-cream-light/50">
                        <td className="px-4 py-3 sm:px-5">
                          <p className="truncate font-semibold text-ink">{vihar.title}</p>
                          <p className="mt-0.5 truncate text-[11px] text-faint">{routeOf(vihar)}</p>
                          {sadhuSummary && (
                            <p
                              className="mt-0.5 break-words text-[11px] font-medium text-muted sm:truncate"
                              title={`Sadhu Ji: ${sadhuSummary}`}
                            >
                              <span className="font-semibold text-ink">Sadhu Ji:</span> {sadhuSummary}
                            </p>
                          )}
                          {sadhviSummary && (
                            <p
                              className="mt-0.5 break-words text-[11px] font-medium text-muted sm:truncate"
                              title={`Sadhvi Ji: ${sadhviSummary}`}
                            >
                              <span className="font-semibold text-ink">Sadhvi Ji:</span> {sadhviSummary}
                            </p>
                          )}
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10.5px] font-medium text-faint sm:hidden">
                            <span className="min-w-0 truncate">{formatDates(vihar)}</span>
                            {startSlot && (
                              <span className="inline-flex shrink-0 items-center rounded-full border border-brand/20 bg-cream-deep/75 px-2 py-0.5 text-[10px] font-semibold leading-tight text-brand-deep">
                                {startSlot}
                              </span>
                            )}
                            <span className="whitespace-nowrap">
                              · {sevaks} {sevaks === 1 ? 'sevak' : 'sevaks'}
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 sm:hidden">
                            <StatusPill status={statusOf(vihar)} />
                            <button
                              type="button"
                              aria-label={`Manage sevaks for ${vihar.title}`}
                              onClick={() => openRosterDialog(vihar.id)}
                              className="inline-flex min-h-11 items-center gap-1 rounded-full border border-line bg-cream-light px-3 py-1 text-[11px] font-semibold text-muted transition hover:border-brand/30 hover:text-brand-deep sm:min-h-8"
                            >
                              <UsersIcon className="size-3.5" />
                              <span>Sevaks</span>
                            </button>
                          </div>
                        </td>
                        <td className="hidden px-3 py-3 text-[12px] text-muted sm:table-cell">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="whitespace-nowrap">{formatDates(vihar)}</span>
                            {startSlot && (
                              <span className="inline-flex shrink-0 items-center rounded-full border border-brand/20 bg-cream-deep/75 px-2 py-0.5 text-[10px] font-semibold leading-tight text-brand-deep">
                                {startSlot}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="hidden px-3 py-3 sm:table-cell">
                          <StatusPill status={statusOf(vihar)} />
                        </td>
                        <td className="hidden px-3 py-3 text-right sm:table-cell">
                          <button
                            type="button"
                            aria-label={`Manage sevaks for ${vihar.title}`}
                            title={`Manage sevaks for ${vihar.title}`}
                            onClick={() => openRosterDialog(vihar.id)}
                            className="inline-flex min-h-11 items-center justify-end gap-1.5 rounded-lg border border-transparent px-2 py-1 font-semibold tabular-nums text-ink transition hover:border-line hover:bg-cream-light hover:text-brand-deep sm:min-h-8"
                          >
                            <UsersIcon className="size-3.5 text-faint" />
                            <span>{sevaks}</span>
                          </button>
                        </td>
                        <td className="px-3 py-3 text-right sm:px-5">
                          <button
                            type="button"
                            disabled={!isSuperAdmin}
                            title={isSuperAdmin ? `Delete ${vihar.title}` : 'Only a Super Admin can delete Vihars.'}
                            aria-label={isSuperAdmin ? `Delete ${vihar.title}` : 'Locked: only a Super Admin can delete Vihars.'}
                            onClick={() => {
                              remove.reset();
                              setPendingDelete(vihar);
                            }}
                            className={
                              isSuperAdmin
                                ? 'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11.5px] font-semibold text-red transition hover:border-red/25 hover:bg-red-bg sm:min-h-8 sm:min-w-0'
                                : 'inline-flex min-h-11 min-w-11 cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-line/70 px-2.5 py-1.5 text-[11.5px] font-semibold text-faint/60 sm:min-h-8 sm:min-w-0'
                            }
                          >
                            {isSuperAdmin ? <TrashIcon className="size-3.5" /> : <LockIcon className="size-3.5" />}
                            <span className="hidden sm:inline">{isSuperAdmin ? 'Delete' : 'Locked'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {visible.length === 0 && (
                <div className="px-5 py-14 text-center">
                  <p className="font-display text-base text-ink">
                    {vihars.length ? 'No Vihars match this view' : 'No Vihars yet'}
                  </p>
                  <p className="mx-auto mt-1 max-w-sm text-[12.5px] leading-relaxed text-faint">
                    {vihars.length
                      ? 'Try a different search or status filter.'
                      : 'Publish a Vihar from the mobile admin app and it will appear here.'}
                  </p>
                </div>
              )}
            </div>
          )}

          <p className="flex items-start gap-2 border-t border-line/60 bg-cream-light/40 px-4 py-3 text-[10.5px] leading-relaxed text-faint sm:px-5">
            <LockIcon className="mt-px size-3.5 shrink-0 text-brand-deep" />
            <span>
              Deletion is permanent and removes the Vihar&apos;s registrations, attendance and route.{' '}
              {isSuperAdmin ? 'You are signed in as a Super Admin.' : 'Only a Super Admin can delete Vihars.'}
            </span>
          </p>
        </section>
      </main>

      {activeRosterVihar && (
        <ParticipantsDialog
          key={activeRosterVihar.id}
          token={session.token}
          vihar={activeRosterVihar}
          participants={activeParticipants}
          totalCount={participantCount(activeRosterVihar, registrations)}
          currentUser={user}
          canManage={canManage}
          busy={rosterBusy}
          error={rosterError}
          photoBusy={photoBusy}
          photoError={photoError}
          onClose={closeRosterDialog}
          onRemove={(userId, userName) => {
            withdraw.reset();
            removeParticipant.mutate({
              viharId: activeRosterVihar.id,
              viharTitle: activeRosterVihar.title,
              userId,
              userName,
            });
          }}
          onWithdraw={() => {
            removeParticipant.reset();
            withdraw.mutate({
              viharId: activeRosterVihar.id,
              viharTitle: activeRosterVihar.title,
            });
          }}
          onUploadPhoto={handleUploadPhoto}
          onRemovePhoto={() => {
            uploadPhoto.reset();
            removePhoto.mutate({
              viharId: activeRosterVihar.id,
              viharTitle: activeRosterVihar.title,
            });
          }}
          onClearErrors={clearRosterErrors}
          onSessionExpired={handleSessionExpired}
        />
      )}

      {pendingDelete && (
        <DeleteDialog
          key={pendingDelete.id}
          vihar={pendingDelete}
          busy={remove.isPending}
          error={deleteError}
          onCancel={closeDialog}
          onConfirm={() => remove.mutate({ id: pendingDelete.id, title: pendingDelete.title })}
        />
      )}
    </div>
  );
}
