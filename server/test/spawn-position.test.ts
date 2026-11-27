// Trained units must appear IN FRONT of the building (toward the camera), not
// hidden behind it. In this isometric view screen height grows with (x + y).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILDING_DEFS } from '@age/shared';
import { Game, type RoomMember } from '../src/game/room.ts';

const members: RoomMember[] = [
  { id: 1, name: 'Ana', color: '#f00' },
  { id: 2, name: 'Bot', color: '#00f', isBot: true, difficulty: 'easy' },
];
const noop = (): void => {};
type Internals = { step(): void; updateBuildingTraining(b: unknown, dt: number): void };

test('a trained villager spawns on the front side of the town center', () => {
  for (let run = 0; run < 5; run++) { // several random maps
    const g = new Game(members, noop, noop);
    const tc = [...g.buildings.values()].find((b) => b.owner === 1 && b.type === 'town_center')!;
    const size = BUILDING_DEFS.town_center.size;
    const before = new Set(g.units.keys());
    tc.queue.push({ unit: 'villager', progress: 1 });
    (g as unknown as Internals).updateBuildingTraining(tc, 0.1);
    const spawned = [...g.units.values()].find((u) => !before.has(u.id));
    assert.ok(spawned, 'villager was created');
    const depth = Math.floor(spawned.x) + Math.floor(spawned.y);
    const centerDepth = tc.tileX + tc.tileY + size - 1; // the building's middle row
    assert.ok(depth > centerDepth, `spawned behind the building (depth ${depth} <= ${centerDepth})`);
  }
});
