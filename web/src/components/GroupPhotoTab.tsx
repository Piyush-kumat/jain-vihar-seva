import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { api, ApiError } from '../api/client';
import { viharPhotoKey } from '../api/keys';
import type { Vihar } from '../api/schemas';
import { DownloadIcon, PhotoIcon, TrashIcon, UploadIcon } from './icons';

type Props = {
  token: string;
  vihar: Vihar;
  isActive: boolean;
  canManage: boolean;
  photoBusy: boolean;
  photoError: string | null;
  confirmRemovePhoto: boolean;
  onSetConfirmRemovePhoto: (confirming: boolean) => void;
  onPreparingChange: (preparing: boolean) => void;
  onUploadPhoto: (dataUrl: string) => void;
  onRemovePhoto: () => void;
  onClearErrors: () => void;
  onSessionExpired: () => void;
};

function downloadNameFor(title: string, mime: string | null): string {
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'vihar';
  return `${slug}-group-photo.${ext}`;
}

export default function GroupPhotoTab({
  token,
  vihar,
  isActive,
  canManage,
  photoBusy,
  photoError,
  confirmRemovePhoto,
  onSetConfirmRemovePhoto,
  onPreparingChange,
  onUploadPhoto,
  onRemovePhoto,
  onClearErrors,
  onSessionExpired,
}: Props) {
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [localPhotoError, setLocalPhotoError] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoMime, setPhotoMime] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeViharIdRef = useRef(vihar.id);
  const mountedRef = useRef(true);

  const hasPhoto = Boolean(vihar.photoVersion);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      onPreparingChange(false);
    };
  }, [onPreparingChange]);

  useEffect(() => {
    activeViharIdRef.current = vihar.id;
    setLocalPhotoError(null);
    setIsDragging(false);
  }, [vihar.id]);

  const photoQuery = useQuery({
    queryKey: viharPhotoKey(vihar.id, vihar.photoVersion),
    queryFn: ({ signal }) => api.fetchViharPhoto(token, vihar.id, vihar.photoVersion, signal),
    enabled: isActive && hasPhoto,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    retry: (count, err) =>
      !(err instanceof ApiError && (err.status === 401 || err.status === 404)) && count < 1,
  });

  useEffect(() => {
    if (photoQuery.error instanceof ApiError && photoQuery.error.status === 401) {
      onSessionExpired();
    }
  }, [photoQuery.error, onSessionExpired]);

  useEffect(() => {
    const blob = photoQuery.data;
    if (!isActive || !hasPhoto || !blob) {
      setPhotoUrl(null);
      setPhotoMime(null);
      return;
    }

    const objectUrl = URL.createObjectURL(blob);
    setPhotoUrl(objectUrl);
    setPhotoMime(blob.type || 'image/jpeg');

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [isActive, hasPhoto, photoQuery.data]);

  const handlePhotoFile = useCallback(
    async (file: Blob) => {
      if (!canManage || photoBusy || preparingPhoto) return;
      const targetViharId = vihar.id;
      onSetConfirmRemovePhoto(false);
      setLocalPhotoError(null);
      onClearErrors();
      setPreparingPhoto(true);
      onPreparingChange(true);
      try {
        const { preparePhotoDataUrl } = await import('../lib/image');
        const dataUrl = await preparePhotoDataUrl(file);
        if (!mountedRef.current || activeViharIdRef.current !== targetViharId) return;
        onUploadPhoto(dataUrl);
      } catch (err) {
        if (!mountedRef.current || activeViharIdRef.current !== targetViharId) return;
        setLocalPhotoError(err instanceof Error ? err.message : 'Could not prepare that photo.');
      } finally {
        if (mountedRef.current) {
          setPreparingPhoto(false);
          onPreparingChange(false);
        }
      }
    },
    [
      canManage,
      photoBusy,
      preparingPhoto,
      vihar.id,
      onSetConfirmRemovePhoto,
      onClearErrors,
      onPreparingChange,
      onUploadPhoto,
    ],
  );

  useEffect(() => {
    if (!isActive || !canManage) return;
    const onPaste = (event: ClipboardEvent) => {
      if (photoBusy || preparingPhoto) return;
      const items = Array.from(event.clipboardData?.items ?? []);
      const fileItems = items.filter(item => item.kind === 'file');
      const imageItem = fileItems.find(item => item.type.startsWith('image/'));
      let file: File | null = imageItem?.getAsFile() ?? null;
      if (!file) {
        const files = Array.from(event.clipboardData?.files ?? []);
        file =
          files.find(candidate => candidate.type.startsWith('image/')) ??
          files[0] ??
          fileItems[0]?.getAsFile() ??
          null;
      }
      if (!file) return;
      event.preventDefault();
      void handlePhotoFile(file);
    };
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('paste', onPaste);
    };
  }, [isActive, canManage, photoBusy, preparingPhoto, handlePhotoFile]);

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

  const photoLoadError =
    photoQuery.error instanceof ApiError && photoQuery.error.status !== 401
      ? photoQuery.error.message
      : photoQuery.error && !(photoQuery.error instanceof ApiError)
        ? 'Could not load the group photo.'
        : null;

  const activePhotoError = localPhotoError ?? photoError ?? photoLoadError;
  const photoActionBusy = photoBusy || preparingPhoto;
  const isConfirmingPhotoRemove = canManage && hasPhoto && confirmRemovePhoto;
  const showPhotoSkeleton =
    hasPhoto &&
    !photoQuery.isError &&
    (photoQuery.isPending || (Boolean(photoQuery.data) && !photoUrl));

  return (
    <div className="space-y-4">
      {activePhotoError && (
        <p
          role="alert"
          className="rounded-lg bg-red-bg px-3 py-2 text-xs font-medium text-red [overflow-wrap:anywhere]"
        >
          {activePhotoError}
        </p>
      )}

      {hasPhoto ? (
        <div className="overflow-hidden rounded-xl border border-line/80 bg-cream-light/50 p-3">
          {showPhotoSkeleton ? (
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
                className="btn-press inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:border-brand/30 hover:text-brand-deep sm:min-h-9"
              >
                <DownloadIcon className="size-3.5 shrink-0" />
                <span>Download photo</span>
              </a>
            ) : (
              <span />
            )}

            {canManage && !isConfirmingPhotoRemove && (
              <button
                type="button"
                disabled={photoActionBusy}
                onClick={() => onSetConfirmRemovePhoto(true)}
                className="btn-press inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-red hover:border-red/25 hover:bg-red-bg disabled:opacity-60 sm:min-h-9"
              >
                <TrashIcon className="size-3.5 shrink-0" />
                <span>Remove photo</span>
              </button>
            )}
          </div>

          {isConfirmingPhotoRemove && (
            <div className="mt-3 rounded-lg border border-red/20 bg-red-bg/60 p-3">
              <p className="text-xs leading-relaxed text-ink [overflow-wrap:anywhere]">
                Remove the group photo for <span className="font-semibold">{vihar.title}</span>?
              </p>
              <div className="mt-2.5 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={photoActionBusy}
                  onClick={() => onSetConfirmRemovePhoto(false)}
                  className="btn-press min-h-10 rounded-lg border border-line bg-white px-3 py-1 text-xs font-semibold text-muted hover:bg-cream-light disabled:opacity-60 sm:min-h-8 sm:px-2.5"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={photoActionBusy}
                  onClick={onRemovePhoto}
                  className="btn-press min-h-10 rounded-lg bg-red px-3 py-1 text-xs font-semibold text-white hover:bg-[#8c2508] disabled:opacity-60 sm:min-h-8 sm:px-2.5"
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
          <p className="mt-2 font-display text-sm font-semibold text-ink">
            No group photo uploaded yet.
          </p>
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
          className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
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
            className="btn-press mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-deep px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-ink disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-9"
          >
            <UploadIcon className="size-3.5 shrink-0" />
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
  );
}
