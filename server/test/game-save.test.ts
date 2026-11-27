// Round-trip tests for Game.serialize() / restore (server/src/game/room.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, type RoomMember } from '../src/game/room.ts';

const members: RoomMember[] = [
  { id: 5, name: 'Ana', color: '#f00' },
  { id: 7, name: 'Bot 1', color: '#00f', isBot: true, difficulty: 'normal' },
];
const noop = (): void => {};
// step() is private; tests drive the simulation directly instead of via the timer.
const run = (g: Game, ticks: number): void => {
  for (let i = 0; i < ticks; i++) (g as unknown as { step(): void }).step();
};

function freshGame(): Game {
  const g = new Game(members, noop, noop);
  run(g, 120); // ~12 s of play: bots act, villagers move
  return g;
}

test('serialize() survives JSON and restores an identical state', () => {
  const g = freshGame();
  const saved = JSON.parse(JSON.stringify(g.serialize()));
  const idMap = new Map([[5, 5], [7, 7]]);
  const r = new Game(members, noop, noop, 'normal', 'classic', { state: saved, idMap });
  assert.deepEqual(JSON.parse(JSON.stringify(r.serialize())), saved);
  assert.equal(r.gameSeconds, g.gameSeconds);
  assert.equal(r.isPaused, true, 'a loaded game starts paused');
});

test('player ids are remapped everywhere on load', () => {
  const g = freshGame();
  const saved = g.serialize();
  const newMembers: RoomMember[] = [
    { id: 100, name: 'Ana', color: '#f00' },
    { id: 200, name: 'Bot 1', color: '#00f', isBot: true, difficulty: 'hard' },
  ];
  const idMap = new Map([[5, 100], [7, 200]]);
  const r = new Game(newMembers, noop, noop, 'normal', 'classic', { state: saved, idMap });

  assert.deepEqual([...r.players.keys()].sort(), [100, 200]);
  const owners = new Set([...r.units.values(), ...r.buildings.values()].map((e) => e.owner));
  assert.deepEqual([...owners].sort(), [100, 200]);
  assert.ok(r.botIds.has(200) && !r.botIds.has(100));
  assert.equal(r.players.get(200)?.difficulty, 'hard');
  assert.equal(r.units.size, g.units.size);
  assert.deepEqual(r.players.get(100)?.resources, g.players.get(5)?.resources);
});

test('a restored game keeps simulating after resume', () => {
  const g = freshGame();
  const r = new Game(members, noop, noop, 'normal', 'classic', {
    state: g.serialize(),
    idMap: new Map([[5, 5], [7, 7]]),
  });
  const before = r.tickNow;
  run(r, 10);
  assert.equal(r.tickNow, before, 'paused: nothing advances');
  r.setPaused(5, false);
  run(r, 50);
  assert.equal(r.tickNow, before + 50);
});

test('saving does not alias live state', () => {
  const g = freshGame();
  const saved = g.serialize();
  const u = [...g.units.values()][0];
  const savedU = saved.units.find((x) => x.id === u.id)!;
  u.x += 3;
  assert.notEqual(savedU.x, u.x);
});
