export const snapshotKey = ['snapshot'] as const;

export const viharPhotoPrefix = (viharId: string) => ['vihar-photo', viharId] as const;

export const viharPhotoKey = (viharId: string, version: string | null | undefined) =>
  ['vihar-photo', viharId, version ?? null] as const;
