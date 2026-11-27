// Unit tests for the saved-games store (server/src/saves.ts).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'aoa-saves-'));
process.env.SAVES_DIR = dir; // must be set before the module is imported
const saves = await import('../src/saves.ts');

const fakeData = (savedBy = 'Ana') => ({
  savedAt: Date.now(),
  savedBy,
  room: { mode: 'normal' as const, terrain: 'classic' as const, fog: false, broadcast: true },
  players: [{ id: 1, name: savedBy, color: '#f00', isBot: false, defeated: false }],
  gameSeconds: 42,
  state: { version: 1 } as never,
});

before(() => {});
after(() => rmSync(dir, { recursive: true, force: true }));

test('normalizeEmail trims, lowercases and rejects junk', () => {
  assert.equal(saves.normalizeEmail('  Ana@Mail.COM '), 'ana@mail.com');
  assert.equal(saves.normalizeEmail('not-an-email'), null);
  assert.equal(saves.normalizeEmail('a@b'), null);
  assert.equal(saves.normalizeEmail(123), null);
});

test('saves are scoped to their email and the email is never stored in clear', () => {
  const f = saves.writeSave('ana@mail.com', fakeData());
  saves.writeSave('bob@mail.com', fakeData('Bob'));
  assert.deepEqual(saves.listSaves('ana@mail.com').map((s) => s.id), [f.id]);
  assert.ok(saves.readOwnSave(f.id, 'ana@mail.com'));
  assert.equal(saves.readOwnSave(f.id, 'bob@mail.com'), null);
  const raw = readFileSync(join(dir, `${f.id}.json`), 'utf8');
  assert.ok(!raw.includes('ana@mail.com'));
});

test('delete only works for the owner', () => {
  const f = saves.writeSave('carl@mail.com', fakeData('Carl'));
  assert.equal(saves.deleteSave(f.id, 'other@mail.com'), false);
  assert.equal(saves.deleteSave(f.id, 'carl@mail.com'), true);
  assert.equal(saves.listSaves('carl@mail.com').length, 0);
});

test('ids that could escape the folder are rejected', () => {
  assert.equal(saves.readSave('../../etc/passwd'), null);
  assert.equal(saves.deleteSave('../x', 'ana@mail.com'), false);
});

test('keeps at most 20 saves per email, dropping the oldest', () => {
  for (let i = 0; i < 23; i++) saves.writeSave('many@mail.com', { ...fakeData('M'), savedAt: 1000 + i });
  const list = saves.listSaves('many@mail.com');
  assert.equal(list.length, 20);
  assert.equal(list[0].savedAt, 1022); // newest first
  assert.equal(list[19].savedAt, 1003);
  assert.ok(readdirSync(dir).length >= 20);
});
