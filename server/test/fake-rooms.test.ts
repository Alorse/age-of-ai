// The lobby's fake "in game" showcase rooms are disabled unless FAKE_ROOMS=1.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import type { ServerMessage } from '@age/shared';
import { Lobby } from '../src/lobby.ts';

const original = process.env.FAKE_ROOMS;
after(() => {
  if (original === undefined) delete process.env.FAKE_ROOMS;
  else process.env.FAKE_ROOMS = original;
});

function roomListOf(lobby: Lobby): { id: string }[] {
  const inbox: ServerMessage[] = [];
  const conn = lobby.connect((m) => inbox.push(m));
  lobby.handleMessage(conn.id, { type: 'listRooms' });
  const list = [...inbox].reverse().find((m) => m.type === 'roomList');
  assert.ok(list && list.type === 'roomList');
  return list.rooms;
}

test('no fake rooms by default', () => {
  delete process.env.FAKE_ROOMS;
  assert.deepEqual(roomListOf(new Lobby()), []);
});

test('FAKE_ROOMS=1 brings the showcase rooms back', () => {
  process.env.FAKE_ROOMS = '1';
  const rooms = roomListOf(new Lobby());
  assert.ok(rooms.length >= 4 && rooms.every((r) => r.id.startsWith('live-')));
});
