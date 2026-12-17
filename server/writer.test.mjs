import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acquireWriter } from './writer.mjs';

test('a second writer cannot open the same pilot before shutdown', t => {
  const dir = mkdtempSync(join(tmpdir(), 'vrhub-lock-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const release = acquireWriter(dir);
  try {
    assert.throws(() => acquireWriter(dir), /already owns/);
  } finally {
    release();
  }
  acquireWriter(dir)();
});
