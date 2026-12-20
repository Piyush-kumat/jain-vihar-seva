import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { api, ApiError, clearStateCache, viharShareLink } from '../api/client';
import { snapshotKey, viharPhotoPrefix } from '../api/keys';
import type { Attendance, Registration, Snapshot, User, Vihar } from '../api/schemas';
import { dismissNotifications, notifyError, notifySuccess } from '../lib/notify';
import {
  canManageParticipants,
  canReopenVihar,
  countRegistrationsByVihar,
  filterVihars,
  formatDates,
  formatSadhuSummary,
  formatSadhviSummary,
  formatStartSlot,
  indiaToday,
  participantCount,
  participantsFor,
  routeOf,
  statusOf,
  summarize,
  type Participant,
  type StatusFilter,
  type ViharStatus,
} from '../lib/vihars';
import { useSession, type Session } from '../session';
import { Brand } from './Brand';
import StatusPill from './StatusPill';
import {
  AlertIcon,
  CheckIcon,
  LinkIcon,
  LockIcon,
  LogoutIcon,
  RefreshIcon,
  ReopenIcon,
  SearchIcon,
  TrashIcon,
  UsersIcon,
} from './icons';

const loadDeleteDialog = () => import('./DeleteDialog');
const loadParticipantsDialog = () => import('./ParticipantsDialog');

const DeleteDialog = lazy(loadDeleteDialog);
const ParticipantsDialog = lazy(loadParticipantsDialog);

const EMPTY_VIHARS: Vihar[] = [];
const EMPTY_REGISTRATIONS: Registration[] = [];
const EMPTY_ATTENDANCE: Attendance[] = [];
const EMPTY_USERS: User[] = [];
const EMPTY_SANGHS: Snapshot['state']['sanghs'] = [];
const EMPTY_PARTICIPANTS: Participant[] = [];
const SKELETON_ROWS = [0, 1, 2, 3] as const;

function initials(name: string): string {
  const letters = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('');
  return letters || 'A';
}

function withoutRegistration(snapshot: Snapshot, viharId: string, userId: string): Snapshot {
  const nextRegistrations = snapshot.state.registrations.filter(
    reg => !(reg.viharId === viharId && reg.userId === userId),
  );
  const removed = nextRegistrations.length < snapshot.state.registrations.length;
  const nextAttendance = snapshot.state.attendance.filter(
    att => !(att.viharId === viharId && att.userId === userId),
  );
  const nextVihars = removed
    ? snapshot.state.vihars.map(vihar =>
        vihar.id === viharId && typeof vihar.participants === 'number'
          ? { ...vihar, participants: Math.max(0, vihar.participants - 1) }
          : vihar,
      )
    : snapshot.state.vihars;

  return {
    ...snapshot,
    state: {
      ...snapshot.state,
      vihars: nextVihars,
      registrations: nextRegistrations,
      attendance: nextAttendance,
    },
  };
}

function withoutPhoto(snapshot: Snapshot, viharId: string): Snapshot {
  return {
    ...snapshot,
    state: {
      ...snapshot.state,
      vihars: snapshot.state.vihars.map(vihar =>
        vihar.id === viharId ? { ...vihar, photoVersion: null } : vihar,
      ),
    },
  };
}

function withCompletion(snapshot: Snapshot, viharId: string, completed: boolean): Snapshot {
  const today = indiaToday();
  const completedAt = completed ? new Date().toISOString() : null;
  return {
    ...snapshot,
    state: {
      ...snapshot.state,
      vihars: snapshot.state.vihars.map(vihar => {
        if (vihar.id !== viharId) return vihar;
        const nextStatus: ViharStatus = completed
          ? 'completed'
          : vihar.endDate < today
            ? 'completed'
            : vihar.startDate <= today
              ? 'active'
              : 'planned';
        return { ...vihar, status: nextStatus, completedAt };
      }),
    },
  };
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to legacy copy below.
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

function Stat({
  label,
  value,
  hint,
  accent = false,
  loading = false,
}: {
  label: string;
  value: number;
  hint: string;
  accent?: boolean;
  loading?: boolean;
}) {
  return (
    <div
      className={`min-w-0 rounded-2xl border p-3.5 sm:p-4 ${
        accent ? 'border-brand/25 bg-gradient-to-br from-white to-cream-deep' : 'border-line bg-white'
      }`}
    >
      <p className="truncate text-[11px] font-bold uppercase tracking-[0.14em] text-faint">{label}</p>
      {loading ? (
        <div className="skeleton mt-2 h-[26px] w-14 rounded-md" aria-hidden="true" />
      ) : (
        <p className={`mt-2 font-display text-[26px] leading-none tabular-nums ${accent ? 'text-brand-deep' : 'text-ink'}`}>
          {value}
        </p>
      )}
      <p className="mt-1.5 truncate text-[11.5px] text-faint">{hint}</p>
    </div>
  );
}

function DialogSuspenseFallback({ open }: { open: boolean }) {
  if (!open) return null;
  return <div className="fixed inset-0 z-50 bg-ink/25 backdrop-blur-[2px]" aria-hidden="true" />;
}

export default function Console({ session }: { session: Session }) {
  const { clear } = useSession();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [pendingDelete, setPendingDelete] = useState<Vihar | null>(null);
  const [deleteMounted, setDeleteMounted] = useState(false);
  const [activeRosterViharId, setActiveRosterViharId] = useState<string | null>(null);
  const [rosterMounted, setRosterMounted] = useState(false);

  const snapshotQuery = useQuery({
    queryKey: snapshotKey,
    queryFn: () => api.fetchState(session.token),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 2,
  });

  const remove = useMutation({
    mutationFn: ({ id }: { id: string; title: string }) => api.deleteVihar(session.token, id),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: snapshotKey });
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(snapshotKey, data);
      queryClient.removeQueries({ queryKey: viharPhotoPrefix(variables.id) });
      setPendingDelete(null);
      setActiveRosterViharId(current => (current === variables.id ? null : current));
      notifySuccess(`“${variables.title}” was deleted.`);
    },
  });

  const complete = useMutation({
    mutationFn: ({ viharId, completed }: { viharId: string; viharTitle: string; completed: boolean }) =>
      api.completeVihar(session.token, viharId, completed),
    onMutate: async variables => {
      await queryClient.cancelQueries({ queryKey: snapshotKey });
      const previous = queryClient.getQueryData<Snapshot>(snapshotKey);
      if (previous) {
        queryClient.setQueryData(
          snapshotKey,
          withCompletion(previous, variables.viharId, variables.completed),
        );
      }
      return { previous };
    },
    onError: (error, variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(snapshotKey, context.previous);
      }
      if (error instanceof ApiError && error.status === 401) return;
      const fallback = variables.completed
        ? 'Could not mark this Vihar as done.'
        : 'Could not reopen this Vihar.';
      notifyError(error instanceof ApiError ? error.message : fallback);
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(snapshotKey, data);
      notifySuccess(
        variables.completed
          ? `“${variables.viharTitle}” was marked done.`
          : `“${variables.viharTitle}” was reopened.`,
      );
    },
  });

  const removeParticipant = useMutation({
    mutationFn: ({ viharId, userId }: { viharId: string; viharTitle: string; userId: string; userName: string }) =>
      api.removeParticipant(session.token, viharId, userId),
    onMutate: async variables => {
      await queryClient.cancelQueries({ queryKey: snapshotKey });
      const previous = queryClient.getQueryData<Snapshot>(snapshotKey);
      if (previous) {
        queryClient.setQueryData(snapshotKey, withoutRegistration(previous, variables.viharId, variables.userId));
      }
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(snapshotKey, context.previous);
      }
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(snapshotKey, data);
      notifySuccess(`“${variables.userName}” was removed from “${variables.viharTitle}”.`);
    },
  });

  const withdraw = useMutation({
    mutationFn: ({ viharId }: { viharId: string; viharTitle: string }) =>
      api.withdrawRegistration(session.token, viharId),
    onMutate: async variables => {
      await queryClient.cancelQueries({ queryKey: snapshotKey });
      const previous = queryClient.getQueryData<Snapshot>(snapshotKey);
      if (previous) {
        queryClient.setQueryData(
          snapshotKey,
          withoutRegistration(previous, variables.viharId, previous.currentUserId),
        );
      }
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(snapshotKey, context.previous);
      }
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(snapshotKey, data);
      notifySuccess(`You withdrew from “${variables.viharTitle}”.`);
    },
  });

  const uploadPhoto = useMutation({
    mutationFn: ({ viharId, dataUrl }: { viharId: string; viharTitle: string; dataUrl: string }) =>
      api.uploadViharPhoto(session.token, viharId, dataUrl),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: snapshotKey });
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(snapshotKey, data);
      notifySuccess(`Group photo updated for “${variables.viharTitle}”.`);
    },
  });

  const removePhoto = useMutation({
    mutationFn: ({ viharId }: { viharId: string; viharTitle: string }) =>
      api.removeViharPhoto(session.token, viharId),
    onMutate: async variables => {
      await queryClient.cancelQueries({ queryKey: snapshotKey });
      const previous = queryClient.getQueryData<Snapshot>(snapshotKey);
      if (previous) {
        queryClient.setQueryData(snapshotKey, withoutPhoto(previous, variables.viharId));
      }
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(snapshotKey, context.previous);
      }
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(snapshotKey, data);
      queryClient.removeQueries({ queryKey: viharPhotoPrefix(variables.viharId) });
      notifySuccess(`Group photo removed from “${variables.viharTitle}”.`);
    },
  });

  const resetSessionState = useCallback(() => {
    clearStateCache(session.token);
    dismissNotifications();
    queryClient.clear();
    clear();
  }, [session.token, queryClient, clear]);

  const signOut = useMutation({
    mutationFn: () => api.logout(session.token),
    onSettled: resetSessionState,
  });

  const expired =
    (snapshotQuery.error instanceof ApiError && snapshotQuery.error.status === 401) ||
    (remove.error instanceof ApiError && remove.error.status === 401) ||
    (complete.error instanceof ApiError && complete.error.status === 401) ||
    (removeParticipant.error instanceof ApiError && removeParticipant.error.status === 401) ||
    (withdraw.error instanceof ApiError && withdraw.error.status === 401) ||
    (uploadPhoto.error instanceof ApiError && uploadPhoto.error.status === 401) ||
    (removePhoto.error instanceof ApiError && removePhoto.error.status === 401);

  useEffect(() => {
    if (!expired) return;
    resetSessionState();
  }, [expired, resetSessionState]);

  const snapshot = snapshotQuery.data;
  const vihars = snapshot?.state.vihars ?? EMPTY_VIHARS;
  const registrations = snapshot?.state.registrations ?? EMPTY_REGISTRATIONS;
  const attendance = snapshot?.state.attendance ?? EMPTY_ATTENDANCE;
  const users = snapshot?.state.users ?? EMPTY_USERS;
  const sanghs = snapshot?.state.sanghs ?? EMPTY_SANGHS;
  const user = users.find(candidate => candidate.id === snapshot?.currentUserId) ?? session.user;
  const isSuperAdmin = user.role === 'Super Admin';
  const canManage = canManageParticipants(user.role);
  const isInitialLoading = snapshotQuery.isPending;

  const registrationCounts = useMemo(
    () => countRegistrationsByVihar(registrations),
    [registrations],
  );
  const summary = useMemo(
    () => summarize(vihars, registrations, registrationCounts),
    [vihars, registrations, registrationCounts],
  );
  const visible = useMemo(
    () => filterVihars(vihars, { query: deferredQuery, status }),
    [vihars, deferredQuery, status],
  );

  const activeRosterVihar = useMemo(
    () => vihars.find(vihar => vihar.id === activeRosterViharId) ?? null,
    [vihars, activeRosterViharId],
  );

  const activeParticipants = useMemo(
    () => (activeRosterVihar ? participantsFor(activeRosterVihar, registrations, users, attendance) : EMPTY_PARTICIPANTS),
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

  const openDeleteDialog = (vihar: Vihar) => {
    remove.reset();
    setDeleteMounted(true);
    setPendingDelete(vihar);
  };

  const closeDialog = () => {
    if (remove.isPending) return;
    setPendingDelete(null);
    remove.reset();
  };

  const openRosterDialog = (viharId: string) => {
    clearRosterErrors();
    setRosterMounted(true);
    setActiveRosterViharId(viharId);
  };

  const closeRosterDialog = () => {
    if (rosterBusy || photoBusy) return;
    setActiveRosterViharId(null);
    clearRosterErrors();
  };

  const prefetchDelete = () => {
    if (isSuperAdmin) void loadDeleteDialog();
  };

  const prefetchRoster = () => {
    void loadParticipantsDialog();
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

  const handleCopyShareLink = useCallback(async (vihar: Vihar) => {
    const url = viharShareLink(vihar.id);
    const copied = await copyToClipboard(url);
    if (copied) {
      notifySuccess(`Share link copied for “${vihar.title}”.`);
    } else {
      notifyError(`Could not copy share link. URL: ${url}`);
    }
  }, []);

  const completeMutate = complete.mutate;
  const handleToggleComplete = useCallback(
    (vihar: Vihar, completed: boolean) => {
      completeMutate({ viharId: vihar.id, viharTitle: vihar.title, completed });
    },
    [completeMutate],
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
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="hidden min-w-0 text-right sm:block">
              <p className="truncate text-[13px] font-semibold leading-tight text-ink">{user.name}</p>
              <p className="truncate text-[11px] text-faint">{user.role}</p>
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
              className="btn-press inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-[12px] font-semibold text-muted hover:border-brand/30 hover:text-brand-deep disabled:opacity-60 sm:min-h-9 sm:px-2.5 sm:text-[11.5px]"
            >
              <LogoutIcon className="size-3.5 shrink-0" />
              {signOut.isPending ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl px-4 pb-14 pt-6 sm:px-5 sm:pt-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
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
            className="btn-press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-[12.5px] font-semibold text-muted shadow-sm hover:border-brand/30 hover:text-brand-deep disabled:opacity-60 sm:min-h-9 sm:px-3"
          >
            <RefreshIcon className={`size-3.5 shrink-0 ${snapshotQuery.isFetching ? 'motion-safe:animate-spin' : ''}`} />
            {snapshotQuery.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <Stat label="Total Vihars" value={summary.total} hint="approved and listed" loading={isInitialLoading} />
          <Stat label="Active now" value={summary.active} hint="on yatra today" accent loading={isInitialLoading} />
          <Stat label="Sevaks joined" value={summary.participants} hint="across all Vihars" loading={isInitialLoading} />
          <Stat label="Sanghs" value={sanghs.length} hint="approved Sanghs" loading={isInitialLoading} />
        </div>

        <section
          aria-busy={isInitialLoading || undefined}
          className="mt-5 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_24px_60px_-46px_rgba(31,31,31,0.6)]"
        >
          <div className="flex flex-col gap-3 border-b border-line/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="font-display text-[15px] text-ink">Vihar directory</h2>
              {isInitialLoading ? (
                <span className="skeleton h-5 w-7 rounded-full" aria-hidden="true" />
              ) : (
                <span
                  aria-live="polite"
                  className="shrink-0 rounded-full bg-cream-deep px-2 py-0.5 text-[11px] font-bold tabular-nums text-brand-deep"
                >
                  {visible.length}
                </span>
              )}
              {snapshotQuery.isFetching && !isInitialLoading && (
                <span className="text-[11px] text-faint">syncing…</span>
              )}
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
              <span className="flex min-w-0 items-center gap-2">
                <AlertIcon className="size-3.5 shrink-0" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{queryError}</span>
              </span>
              <button
                type="button"
                onClick={() => void snapshotQuery.refetch()}
                className="btn-press shrink-0 rounded-md border border-red/25 px-2 py-1 text-[11px] font-bold uppercase tracking-wider hover:bg-white/50"
              >
                Retry
              </button>
            </div>
          )}

          {isInitialLoading ? (
            <div className="overflow-x-auto" aria-hidden="true">
              <table className="w-full table-fixed border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line/60 bg-cream-light/40 text-[9.5px] uppercase tracking-[0.14em] text-faint">
                    <th scope="col" className="px-4 py-2.5 font-bold sm:px-5">Vihar</th>
                    <th scope="col" className="hidden px-3 py-2.5 font-bold sm:table-cell sm:w-[144px] md:w-[164px] lg:w-[220px]">Dates</th>
                    <th scope="col" className="hidden px-3 py-2.5 font-bold sm:table-cell sm:w-[100px] md:w-[104px]">Status</th>
                    <th scope="col" className="hidden px-3 py-2.5 text-right font-bold sm:table-cell sm:w-[70px] md:w-[76px] lg:w-[80px]">Sevaks</th>
                    <th scope="col" className="w-[68px] px-3 py-2.5 text-right font-bold sm:w-[152px] md:w-[216px] lg:w-[332px] sm:px-5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {SKELETON_ROWS.map(index => (
                    <tr key={index} className="align-middle">
                      <td className="px-4 py-3 sm:px-5">
                        <div className="skeleton h-5 w-44 max-w-[75%] rounded" />
                        <div className="skeleton mt-1.5 h-3.5 w-36 max-w-[60%] rounded" />
                        <div className="mt-2 flex items-center gap-2 sm:hidden">
                          <div className="skeleton h-6 w-16 rounded-full" />
                          <div className="skeleton h-9 w-20 rounded-full" />
                        </div>
                      </td>
                      <td className="hidden px-3 py-3 sm:table-cell">
                        <div className="skeleton h-4 w-36 rounded" />
                      </td>
                      <td className="hidden px-3 py-3 sm:table-cell">
                        <div className="skeleton h-6 w-16 rounded-full" />
                      </td>
                      <td className="hidden px-3 py-3 text-right sm:table-cell">
                        <div className="skeleton ml-auto h-7 w-12 rounded-lg" />
                      </td>
                      <td className="px-3 py-3 text-right sm:px-5">
                        <div className="skeleton ml-auto h-11 w-11 rounded-lg sm:h-8 sm:w-20" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line/60 bg-cream-light/40 text-[9.5px] uppercase tracking-[0.14em] text-faint">
                    <th scope="col" className="px-4 py-2.5 font-bold sm:px-5">Vihar</th>
                    <th scope="col" className="hidden px-3 py-2.5 font-bold sm:table-cell sm:w-[144px] md:w-[164px] lg:w-[220px]">Dates</th>
                    <th scope="col" className="hidden px-3 py-2.5 font-bold sm:table-cell sm:w-[100px] md:w-[104px]">Status</th>
                    <th scope="col" className="hidden px-3 py-2.5 text-right font-bold sm:table-cell sm:w-[70px] md:w-[76px] lg:w-[80px]">Sevaks</th>
                    <th scope="col" className="w-[68px] px-3 py-2.5 text-right font-bold sm:w-[152px] md:w-[216px] lg:w-[332px] sm:px-5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {visible.map(vihar => {
                    const sadhuSummary = formatSadhuSummary(vihar);
                    const sadhviSummary = formatSadhviSummary(vihar);
                    const startSlot = formatStartSlot(vihar.startSlot);
                    const sevaks = participantCount(vihar, registrationCounts);
                    const rowStatus = statusOf(vihar);
                    const canReopen = canReopenVihar(vihar);
                    const isCompletingRow = complete.isPending && complete.variables?.viharId === vihar.id;
                    return (
                      <tr key={vihar.id} className="row-hover align-middle">
                        <td className="px-4 py-3 sm:px-5">
                          <p className="truncate font-semibold text-ink">{vihar.title}</p>
                          <p className="mt-0.5 truncate text-[11px] text-faint">{routeOf(vihar)}</p>
                          {sadhuSummary && (
                            <p
                              className="mt-0.5 text-[11px] font-medium text-muted [overflow-wrap:anywhere] sm:truncate"
                              title={`Sadhu Ji: ${sadhuSummary}`}
                            >
                              <span className="font-semibold text-ink">Sadhu Ji:</span> {sadhuSummary}
                            </p>
                          )}
                          {sadhviSummary && (
                            <p
                              className="mt-0.5 text-[11px] font-medium text-muted [overflow-wrap:anywhere] sm:truncate"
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
                            <span className="whitespace-nowrap tabular-nums">
                              · {sevaks} {sevaks === 1 ? 'sevak' : 'sevaks'}
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 sm:hidden">
                            <StatusPill status={rowStatus} />
                            <button
                              type="button"
                              aria-label={`Manage sevaks for ${vihar.title}`}
                              onPointerEnter={prefetchRoster}
                              onFocus={prefetchRoster}
                              onClick={() => openRosterDialog(vihar.id)}
                              className="btn-press inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-line bg-cream-light px-3 py-1 text-[11px] font-semibold text-muted hover:border-brand/30 hover:text-brand-deep sm:min-h-8"
                            >
                              <UsersIcon className="size-3.5 shrink-0" />
                              <span>Sevaks</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Copy Share Link for ${vihar.title}`}
                              title="Copy Share Link"
                              onClick={() => void handleCopyShareLink(vihar)}
                              className="btn-press inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-line bg-white px-3 py-1 text-[11px] font-semibold text-muted hover:border-brand/30 hover:text-brand-deep"
                            >
                              <LinkIcon className="size-3.5 shrink-0" />
                              <span>Copy Link</span>
                            </button>
                            {canManage && rowStatus !== 'completed' && (
                              <button
                                type="button"
                                disabled={complete.isPending}
                                aria-label={`Mark Done: ${vihar.title}`}
                                onClick={() => handleToggleComplete(vihar, true)}
                                className="btn-press inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-green/30 bg-green-bg/60 px-3 py-1 text-[11px] font-semibold text-green hover:border-green/50 hover:bg-green-bg disabled:opacity-60"
                              >
                                <CheckIcon className="size-3.5 shrink-0" />
                                <span>{isCompletingRow ? 'Saving…' : 'Mark Done'}</span>
                              </button>
                            )}
                            {canManage && rowStatus === 'completed' && canReopen && (
                              <button
                                type="button"
                                disabled={complete.isPending}
                                aria-label={`Reopen ${vihar.title}`}
                                onClick={() => handleToggleComplete(vihar, false)}
                                className="btn-press inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-brand/25 bg-cream-light px-3 py-1 text-[11px] font-semibold text-brand-deep hover:border-brand/40 hover:bg-cream-deep disabled:opacity-60"
                              >
                                <ReopenIcon className="size-3.5 shrink-0" />
                                <span>{isCompletingRow ? 'Saving…' : 'Reopen'}</span>
                              </button>
                            )}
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
                          <StatusPill status={rowStatus} />
                        </td>
                        <td className="hidden px-3 py-3 text-right sm:table-cell">
                          <button
                            type="button"
                            aria-label={`Manage sevaks for ${vihar.title}`}
                            title={`Manage sevaks for ${vihar.title}`}
                            onPointerEnter={prefetchRoster}
                            onFocus={prefetchRoster}
                            onClick={() => openRosterDialog(vihar.id)}
                            className="btn-press inline-flex min-h-11 items-center justify-end gap-1.5 rounded-lg border border-transparent px-2 py-1 font-semibold tabular-nums text-ink hover:border-line hover:bg-cream-light hover:text-brand-deep sm:min-h-8"
                          >
                            <UsersIcon className="size-3.5 shrink-0 text-faint" />
                            <span>{sevaks}</span>
                          </button>
                        </td>
                        <td className="px-3 py-3 text-right sm:px-5">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              title="Copy Share Link"
                              aria-label={`Copy Share Link for ${vihar.title}`}
                              onClick={() => void handleCopyShareLink(vihar)}
                              className="btn-press hidden min-h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-white px-2 py-1.5 text-[11.5px] font-semibold text-muted hover:border-brand/30 hover:text-brand-deep sm:inline-flex lg:px-2.5"
                            >
                              <LinkIcon className="size-3.5 shrink-0" />
                              <span className="hidden lg:inline">Copy link</span>
                            </button>
                            {canManage && rowStatus !== 'completed' && (
                              <button
                                type="button"
                                disabled={complete.isPending}
                                title={`Mark ${vihar.title} as done`}
                                aria-label={`Mark Done: ${vihar.title}`}
                                onClick={() => handleToggleComplete(vihar, true)}
                                className="btn-press hidden min-h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-green/30 bg-green-bg/60 px-2.5 py-1.5 text-[11.5px] font-semibold text-green hover:border-green/50 hover:bg-green-bg disabled:opacity-60 sm:inline-flex"
                              >
                                <CheckIcon className="size-3.5 shrink-0" />
                                <span>{isCompletingRow ? 'Saving…' : 'Mark Done'}</span>
                              </button>
                            )}
                            {canManage && rowStatus === 'completed' && canReopen && (
                              <button
                                type="button"
                                disabled={complete.isPending}
                                title={`Reopen ${vihar.title}`}
                                aria-label={`Reopen ${vihar.title}`}
                                onClick={() => handleToggleComplete(vihar, false)}
                                className="btn-press hidden min-h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-brand/25 bg-cream-light px-2.5 py-1.5 text-[11.5px] font-semibold text-brand-deep hover:border-brand/40 hover:bg-cream-deep disabled:opacity-60 sm:inline-flex"
                              >
                                <ReopenIcon className="size-3.5 shrink-0" />
                                <span>{isCompletingRow ? 'Saving…' : 'Reopen'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!isSuperAdmin}
                              title={isSuperAdmin ? `Delete ${vihar.title}` : 'Only a Super Admin can delete Vihars.'}
                              aria-label={isSuperAdmin ? `Delete ${vihar.title}` : 'Locked: only a Super Admin can delete Vihars.'}
                              onPointerEnter={prefetchDelete}
                              onFocus={prefetchDelete}
                              onClick={() => openDeleteDialog(vihar)}
                              className={
                                isSuperAdmin
                                  ? 'btn-press inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-line px-2 py-1.5 text-[11.5px] font-semibold text-red hover:border-red/25 hover:bg-red-bg sm:min-h-8 sm:min-w-0 lg:px-2.5'
                                  : 'inline-flex min-h-11 min-w-11 cursor-not-allowed items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-line/70 px-2 py-1.5 text-[11.5px] font-semibold text-faint/60 sm:min-h-8 sm:min-w-0 lg:px-2.5'
                              }
                            >
                              {isSuperAdmin ? <TrashIcon className="size-3.5 shrink-0" /> : <LockIcon className="size-3.5 shrink-0" />}
                              <span className="hidden lg:inline">{isSuperAdmin ? 'Delete' : 'Locked'}</span>
                            </button>
                          </div>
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

      {rosterMounted && (
        <Suspense fallback={<DialogSuspenseFallback open={Boolean(activeRosterVihar)} />}>
          <ParticipantsDialog
            open={Boolean(activeRosterVihar)}
            token={session.token}
            vihar={activeRosterVihar}
            participants={activeParticipants}
            totalCount={activeRosterVihar ? participantCount(activeRosterVihar, registrationCounts) : 0}
            currentUser={user}
            canManage={canManage}
            busy={rosterBusy}
            error={rosterError}
            photoBusy={photoBusy}
            photoError={photoError}
            completeBusy={complete.isPending && complete.variables?.viharId === activeRosterVihar?.id}
            onClose={closeRosterDialog}
            onRemove={(userId, userName) => {
              if (!activeRosterVihar) return;
              withdraw.reset();
              removeParticipant.mutate({
                viharId: activeRosterVihar.id,
                viharTitle: activeRosterVihar.title,
                userId,
                userName,
              });
            }}
            onWithdraw={() => {
              if (!activeRosterVihar) return;
              removeParticipant.reset();
              withdraw.mutate({
                viharId: activeRosterVihar.id,
                viharTitle: activeRosterVihar.title,
              });
            }}
            onUploadPhoto={handleUploadPhoto}
            onRemovePhoto={() => {
              if (!activeRosterVihar) return;
              uploadPhoto.reset();
              removePhoto.mutate({
                viharId: activeRosterVihar.id,
                viharTitle: activeRosterVihar.title,
              });
            }}
            onCopyShareLink={vihar => void handleCopyShareLink(vihar)}
            onToggleComplete={handleToggleComplete}
            onClearErrors={clearRosterErrors}
            onSessionExpired={resetSessionState}
          />
        </Suspense>
      )}

      {deleteMounted && (
        <Suspense fallback={<DialogSuspenseFallback open={Boolean(pendingDelete)} />}>
          <DeleteDialog
            open={Boolean(pendingDelete)}
            vihar={pendingDelete}
            busy={remove.isPending}
            error={deleteError}
            onCancel={closeDialog}
            onConfirm={() => {
              if (!pendingDelete) return;
              remove.mutate({ id: pendingDelete.id, title: pendingDelete.title });
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
