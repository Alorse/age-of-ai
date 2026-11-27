// Saved games — a single overlay with two modes:
//   'save' (in-game): asks for the email and saves the current match;
//   'load' (lobby):   asks for the email, lists its games, resume/delete them.
// No login or password: the email is the key. It's remembered in this browser.

import type { SaveSummary } from '@age/shared';
import { el } from '../ui';
import { t, getLang } from '../i18n';
import { getSavedEmail, saveEmail } from '../identity';

export interface SavesDeps {
  onSave: (email: string) => void;
  onList: (email: string) => void;
  onLoad: (email: string, saveId: string) => void;
  onDelete: (email: string, saveId: string) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function fmtDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return h ? `${h}:${mm}:${String(s).padStart(2, '0')}` : `${mm}:${String(s).padStart(2, '0')}`;
}

export class SavesOverlay {
  readonly el: HTMLElement;
  private card!: HTMLElement;
  private mode: 'save' | 'load' = 'load';
  private emailInput!: HTMLInputElement;
  private listEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private actionBtn!: HTMLButtonElement;
  private saves: SaveSummary[] = [];
  private listedEmail = '';

  constructor(private deps: SavesDeps) {
    this.el = el('div', 'overlay saves-overlay hidden');
    this.build();
    this.el.addEventListener('mousedown', (e) => { if (e.target === this.el) this.hide(); });
    this.el.addEventListener('keydown', (e) => {
      e.stopPropagation(); // keep P/game hotkeys from firing while typing
      if (e.key === 'Escape') this.hide();
      if (e.key === 'Enter') this.submit();
    });
  }

  get visible(): boolean {
    return !this.el.classList.contains('hidden');
  }

  /** Opens in save mode (in-game) or load mode (lobby). */
  show(mode: 'save' | 'load'): void {
    this.mode = mode;
    this.build();
    this.el.classList.remove('hidden');
    this.emailInput.focus();
    // load mode with a remembered email: list right away
    if (mode === 'load' && this.emailInput.value) this.submit();
  }

  hide(): void {
    this.el.classList.add('hidden');
  }

  retranslate(): void {
    this.build();
  }

  private build(): void {
    const card = el('div', 'panel card saves-card');
    card.appendChild(el('h2', '', this.mode === 'save' ? t('save.title_save') : t('save.title_load')));
    card.appendChild(el('p', 'saves-hint', t('save.email_hint')));

    const row = el('div', 'saves-row');
    this.emailInput = el('input', 'txt saves-email');
    this.emailInput.type = 'email';
    this.emailInput.autocomplete = 'email';
    this.emailInput.placeholder = t('save.email_ph');
    this.emailInput.value = getSavedEmail();
    row.appendChild(this.emailInput);
    this.actionBtn = el('button', 'btn primary', this.mode === 'save' ? t('save.do_save') : t('save.do_list'));
    this.actionBtn.addEventListener('click', () => this.submit());
    row.appendChild(this.actionBtn);
    card.appendChild(row);

    this.statusEl = el('div', 'saves-status');
    card.appendChild(this.statusEl);

    this.listEl = el('div', 'saves-list');
    card.appendChild(this.listEl);

    const close = el('button', 'btn', t('save.close'));
    close.addEventListener('click', () => this.hide());
    card.appendChild(close);

    if (this.card) this.card.replaceWith(card);
    else this.el.appendChild(card);
    this.card = card;
    this.renderList();
  }

  private readEmail(): string | null {
    const email = this.emailInput.value.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      this.statusEl.textContent = t('err.bad_email');
      this.statusEl.className = 'saves-status error';
      this.emailInput.focus();
      return null;
    }
    saveEmail(email);
    return email;
  }

  private submit(): void {
    const email = this.readEmail();
    if (!email) return;
    this.statusEl.className = 'saves-status';
    if (this.mode === 'save') {
      this.actionBtn.disabled = true;
      this.statusEl.textContent = t('save.saving');
      this.deps.onSave(email);
    } else {
      this.statusEl.textContent = t('save.loading_list');
      this.deps.onList(email);
    }
  }

  /** The server confirmed the save. */
  onSaved(): void {
    this.actionBtn.disabled = false;
    this.statusEl.textContent = t('save.saved');
    this.statusEl.className = 'saves-status ok';
    window.setTimeout(() => { if (this.mode === 'save') this.hide(); }, 900);
  }

  /** Failed (server error): re-enable the button. */
  onError(): void {
    this.actionBtn.disabled = false;
    this.statusEl.textContent = '';
  }

  setSaves(email: string, saves: SaveSummary[]): void {
    this.listedEmail = email;
    this.saves = Array.isArray(saves) ? saves : [];
    if (this.mode === 'load') {
      this.statusEl.textContent = this.saves.length ? '' : t('save.none');
      this.statusEl.className = 'saves-status';
    }
    this.renderList();
  }

  private renderList(): void {
    if (!this.listEl) return;
    this.listEl.innerHTML = '';
    if (this.mode !== 'load') return;
    const fmt = new Intl.DateTimeFormat(getLang(), { dateStyle: 'medium', timeStyle: 'short' });
    for (const s of this.saves) {
      const item = el('div', 'save-item');
      const main = el('div', 'save-main');
      main.appendChild(el('div', 'save-date', fmt.format(new Date(s.savedAt))));
      const meta = el('div', 'save-meta');
      meta.appendChild(el('span', '', t(s.mode === 'batalha' ? 'save.mode_battle' : 'save.mode_normal')));
      meta.appendChild(el('span', '', `⏱ ${fmtDuration(s.gameSeconds)}`));
      main.appendChild(meta);
      const who = el('div', 'save-players');
      for (const p of s.players) {
        const chip = el('span', `save-chip${p.defeated ? ' dead' : ''}`, `${p.isBot ? '🤖 ' : ''}${p.name}`);
        chip.style.borderColor = p.color;
        who.appendChild(chip);
      }
      main.appendChild(who);
      item.appendChild(main);

      const acts = el('div', 'save-acts');
      const load = el('button', 'btn primary', t('save.resume'));
      load.addEventListener('click', () => {
        this.hide();
        this.deps.onLoad(this.listedEmail, s.id);
      });
      // delete needs 2 clicks (avoid losing a game to a stray click)
      const del = el('button', 'btn danger', t('save.delete'));
      let armed = false;
      del.addEventListener('click', () => {
        if (!armed) { armed = true; del.textContent = t('save.delete_confirm'); return; }
        this.deps.onDelete(this.listedEmail, s.id);
      });
      acts.appendChild(load);
      acts.appendChild(del);
      item.appendChild(acts);
      this.listEl.appendChild(item);
    }
  }
}
