// Saved games: one JSON file per save, in a folder on the server's disk.
// No login: each save belongs to an EMAIL (no password — whoever knows the email
// sees its games). Only the email's HASH is written to disk, never the email.

import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { BotDifficulty, GameMode, SaveSummary, TerrainKind } from '@age/shared';
import type { SavedGameState } from './game/room';

/** Saves folder (relative to the server's working directory). */
const SAVES_DIR = resolve(process.env.SAVES_DIR || 'saves');
/** Max saves per email: the oldest one is dropped beyond this. */
const MAX_SAVES_PER_EMAIL = 20;
const ID_RE = /^[a-z0-9]{12}$/;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

/** Normalizes and validates an email; null if invalid. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const e = raw.trim().toLowerCase();
  return EMAIL_RE.test(e) ? e : null;
}

/** On-disk owner of a save = sha256 of the normalized email. */
function ownerOf(email: string): string {
  return createHash('sha256').update(email).digest('hex');
}

export interface SavedPlayer {
  id: number; // player id AT THE TIME the game was saved
  name: string;
  color: string;
  isBot: boolean;
  difficulty?: BotDifficulty;
  team?: number;
  defeated: boolean;
  clientId?: string; // humans: that slot's browser (to find "which one is me" on load)
}

export interface SaveFile {
  id: string;
  owner: string; // sha256 of the email
  savedAt: number;
  savedBy: string;
  room: { mode: GameMode; terrain: TerrainKind; fog: boolean; broadcast: boolean };
  players: SavedPlayer[];
  gameSeconds: number;
  state: SavedGameState;
}

function ensureDir(): void {
  mkdirSync(SAVES_DIR, { recursive: true });
}

function pathOf(id: string): string | null {
  return ID_RE.test(id) ? join(SAVES_DIR, `${id}.json`) : null; // blocks path traversal
}

export function toSummary(f: SaveFile): SaveSummary {
  return {
    id: f.id,
    savedAt: f.savedAt,
    savedBy: f.savedBy,
    gameSeconds: f.gameSeconds,
    mode: f.room.mode,
    terrain: f.room.terrain,
    players: f.players.map((p) => ({ name: p.name, color: p.color, isBot: p.isBot, defeated: p.defeated })),
  };
}

export function readSave(id: string): SaveFile | null {
  const p = pathOf(id);
  if (!p) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as SaveFile;
  } catch {
    return null;
  }
}

/** Reads a save only if it belongs to this email. */
export function readOwnSave(id: string, email: string): SaveFile | null {
  const f = readSave(id);
  return f && f.owner === ownerOf(email) ? f : null;
}

/** All saves for an email, newest first. */
export function listSaves(email: string): SaveFile[] {
  ensureDir();
  const owner = ownerOf(email);
  const out: SaveFile[] = [];
  for (const name of readdirSync(SAVES_DIR)) {
    if (!name.endsWith('.json')) continue;
    const f = readSave(name.slice(0, -5));
    if (f && f.owner === owner) out.push(f);
  }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}

export function writeSave(email: string, data: Omit<SaveFile, 'id' | 'owner'>): SaveFile {
  ensureDir();
  const file: SaveFile = { id: randomBytes(6).toString('hex'), owner: ownerOf(email), ...data };
  writeFileSync(pathOf(file.id)!, JSON.stringify(file));
  // prune: keep only the MAX newest saves for this email
  for (const old of listSaves(email).slice(MAX_SAVES_PER_EMAIL)) deleteSave(old.id, email);
  return file;
}

/** Deletes a save — only if it belongs to the same email. */
export function deleteSave(id: string, email: string): boolean {
  const f = readOwnSave(id, email);
  const p = pathOf(id);
  if (!f || !p) return false;
  try {
    unlinkSync(p);
    return true;
  } catch {
    return false;
  }
}
