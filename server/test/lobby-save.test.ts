// Integration test: save through the Lobby, "restart" the server, load it back.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ServerMessage } from '@age/shared';

const dir = mkdtempSync(join(tmpdir(), 'aoa-lobby-'));
process.env.SAVES_DIR = dir; // must be set before saves.ts is imported
const { Lobby } = await import('../src/lobby.ts');
after(() => rmSync(dir, { recursive: true, force: true }));

type Lobby = InstanceType<typeof Lobby>;
// Every client leaves its room at the end, even if an assertion failed —
// otherwise a running match timer keeps the test process alive forever.
const cleanups: (() => void)[] = [];
after(() => cleanups.forEach((fn) => fn()));

function client(lobby: Lobby, name: string, clientId: string) {
  const inbox: ServerMessage[] = [];
  const conn = lobby.connect((m) => inbox.push(m));
  const send = (m: Parameters<Lobby['handleMessage']>[1]) => lobby.handleMessage(conn.id, m);
  cleanups.push(() => send({ type: 'leaveRoom' }));
  send({ type: 'setName', name, clientId });
  const last = <T extends ServerMessage['type']>(type: T) =>
    [...inbox].reverse().find((m) => m.type === type) as Extract<ServerMessage, { type: T }> | undefined;
  return { conn, inbox, send, last };
}

test('save in a match, restart, list by email and resume paused', () => {
  const email = 'Player@Example.com';

  // --- session 1: start a match against the default bot and save it
  const lobby1 = new Lobby();
  const a = client(lobby1, 'Ana', 'browser-1');
  a.send({ type: 'createRoom' });
  a.send({ type: 'startGame' });
  assert.ok(a.last('gameStart'), 'match started');

  a.send({ type: 'saveGame', email: 'bad-email' });
  assert.equal(a.last('error')?.code, 'err.bad_email');

  a.send({ type: 'saveGame', email });
  const saved = a.last('gameSaved');
  assert.ok(saved, 'got gameSaved');
  assert.equal(saved.save.players.length, 2);
  a.send({ type: 'leaveRoom' }); // stops the match timer

  // --- session 2: a fresh server process (new ids), same email
  const lobby2 = new Lobby();
  const stranger = client(lobby2, 'Eve', 'browser-x');
  stranger.send({ type: 'listSaves', email: 'eve@example.com' });
  assert.equal(stranger.last('saveList')?.saves.length, 0, 'other emails see nothing');

  const b = client(lobby2, 'Ana', 'browser-2'); // even from another browser
  b.send({ type: 'listSaves', email: email.toLowerCase() });
  const list = b.last('saveList');
  assert.equal(list?.saves.length, 1);
  assert.equal(list?.saves[0].id, saved.save.id);

  b.send({ type: 'loadSave', email, saveId: saved.save.id });
  const start = b.last('gameStart');
  assert.ok(start, 'got gameStart after load');
  assert.equal(start.you, b.conn.id, 'loader controls the saved human slot');
  assert.ok(start.players.some((p) => p.id === b.conn.id && p.name === 'Ana'));
  assert.deepEqual(b.last('gamePaused'), { type: 'gamePaused', paused: true, by: '' });
  // A paused game produces no snapshots, so the loader must get one right away —
  // otherwise the screen shows an empty map until they resume.
  const snap = b.last('snapshot');
  assert.ok(snap, 'got an immediate snapshot while paused');
  assert.ok(snap.units.some((u) => u.owner === b.conn.id), 'snapshot has my units');

  b.send({ type: 'setPause', paused: false });
  assert.equal(b.last('gamePaused')?.paused, false, 'can resume');

  // wrong email cannot load it
  stranger.send({ type: 'loadSave', email: 'eve@example.com', saveId: saved.save.id });
  assert.equal(stranger.last('error')?.code, 'err.save_not_found');

  b.send({ type: 'leaveRoom' });
});
