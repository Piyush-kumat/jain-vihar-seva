import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Hold an OS-backed lock for the process lifetime. SQLite releases it on
// abrupt exit too, so a crash never requires deleting a stale PID file.
export function acquireWriter(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const lock = new DatabaseSync(join(directory, '.writer.sqlite'));
  try {
    lock.exec('BEGIN IMMEDIATE');
  } catch (cause) {
    lock.close();
    if (cause.errcode === 5) throw new Error('Another Vihar Hub server already owns this data directory.', { cause });
    throw cause;
  }
  return () => lock.close();
}
