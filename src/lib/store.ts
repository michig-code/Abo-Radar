import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Sub } from '../types';
import type { AiSettings } from './ai';

/**
 * Speicher: Alle Abos liegen lokal (localStorage) und funktionieren offline.
 * Ist Supabase konfiguriert und das Gerät gekoppelt, wird abgeglichen
 * (pro Abo gewinnt die jüngste Änderung).
 */

const K_SUBS = 'aboradar.subs.v1';
const K_TOKEN = 'aboradar.token.v1';
const K_DIRTY = 'aboradar.dirty.v1';
const K_SINCE = 'aboradar.since.v1';
const K_SET = 'aboradar.settings.v1';

export interface Settings {
  ai: AiSettings;
  updatedAt: number;
  dirty?: boolean;
}
const DEFAULT_SETTINGS: Settings = { ai: { provider: 'anthropic', keys: {}, models: {} }, updatedAt: 0 };

// Nur https://xxxx.supabase.co verwenden: Pfade wie /rest/v1/ und Leerzeichen abschneiden
const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const url = rawUrl
  ? (() => {
      try {
        return new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`).origin;
      } catch {
        return undefined;
      }
    })()
  : undefined;
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
/** Für die Fehlersuche: welche Adresse die App benutzt (nicht geheim). */
export const cloudInfo = {
  raw: (rawUrl || '(leer)').slice(0, 60),
  used: url || '(ungültig)',
  keySet: !!key,
};

export const cloud: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;

const read = <T,>(k: string, fb: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fb;
  } catch {
    return fb;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* Speicher voll oder gesperrt */
  }
};

export type SyncState = 'local' | 'unpaired' | 'syncing' | 'ok' | 'offline' | 'error';

type Listener = () => void;

class Store {
  subs: Record<string, Sub> = read(K_SUBS, {});
  token: string | null = read(K_TOKEN, null);
  dirty: string[] = read(K_DIRTY, []);
  since: number = read(K_SINCE, 0);
  settings: Settings = { ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(K_SET, {}) };
  sync: SyncState = cloud ? (this.token ? 'syncing' : 'unpaired') : 'local';
  lastSync: number | null = null;
  private ls = new Set<Listener>();
  private busy = false;

  on(fn: Listener) {
    this.ls.add(fn);
    return () => void this.ls.delete(fn);
  }
  private emit() {
    this.ls.forEach((f) => f());
  }
  private persist() {
    write(K_SUBS, this.subs);
    write(K_DIRTY, this.dirty);
  }

  list() {
    return Object.values(this.subs).filter((s) => !s.deleted);
  }

  save(s: Sub) {
    this.subs = { ...this.subs, [s.id]: { ...s, updatedAt: Date.now() } };
    if (!this.dirty.includes(s.id)) this.dirty = [...this.dirty, s.id];
    this.persist();
    this.emit();
    void this.syncNow();
  }

  saveSettings(ai: AiSettings) {
    this.settings = { ai, updatedAt: Date.now(), dirty: true };
    write(K_SET, this.settings);
    this.emit();
    void this.syncNow();
  }

  private async syncSettings() {
    if (!cloud || !this.token) return;
    if (this.settings.dirty) {
      const { error } = await cloud.rpc('set_settings', {
        p_token: this.token,
        p_data: this.settings.ai,
        p_updated_at: this.settings.updatedAt,
      });
      if (error) throw error;
      this.settings = { ...this.settings, dirty: false };
    }
    const { data, error } = await cloud.rpc('get_settings', { p_token: this.token });
    if (error) throw error;
    const row = (data as { data: AiSettings; updated_at: number }[] | null)?.[0];
    if (row && Number(row.updated_at) > this.settings.updatedAt) {
      this.settings = { ai: { ...DEFAULT_SETTINGS.ai, ...row.data }, updatedAt: Number(row.updated_at) };
    }
    write(K_SET, this.settings);
  }

  remove(id: string) {
    const s = this.subs[id];
    if (s) this.save({ ...s, deleted: true });
  }

  restore(s: Sub) {
    this.save({ ...s, deleted: false });
  }

  private set(state: SyncState) {
    this.sync = state;
    this.emit();
  }

  /** Abgleich mit Supabase: erst eigene Änderungen hoch, dann Neues runter. */
  async syncNow() {
    if (!cloud || !this.token || this.busy) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return this.set('offline');
    this.busy = true;
    this.set('syncing');
    try {
      for (const id of [...this.dirty]) {
        const s = this.subs[id];
        if (!s) continue;
        const { error } = await cloud.rpc('upsert_sub', {
          p_token: this.token,
          p_id: s.id,
          p_data: s,
          p_updated_at: s.updatedAt,
          p_deleted: !!s.deleted,
        });
        if (error) throw error;
        // nur entfernen, wenn sich das Abo seitdem nicht erneut geändert hat
        if (this.subs[id]?.updatedAt === s.updatedAt) this.dirty = this.dirty.filter((d) => d !== id);
      }
      const { data, error } = await cloud.rpc('list_subs', { p_token: this.token, p_since: this.since });
      if (error) throw error;
      let max = this.since;
      const next = { ...this.subs };
      for (const row of (data || []) as { id: string; data: Sub; updated_at: number; deleted: boolean }[]) {
        max = Math.max(max, Number(row.updated_at));
        const mine = next[row.id];
        if (!mine || Number(row.updated_at) >= mine.updatedAt) {
          next[row.id] = { ...row.data, id: row.id, updatedAt: Number(row.updated_at), deleted: row.deleted };
        }
      }
      this.subs = next;
      this.since = max;
      await this.syncSettings();
      write(K_SINCE, max);
      this.persist();
      this.lastSync = Date.now();
      this.set('ok');
    } catch (e) {
      const msg = String((e as { message?: string })?.message || e);
      if (msg.includes('invalid_token')) {
        // Gerät wurde entfernt
        this.unpair(false);
      } else {
        this.set(navigator.onLine === false ? 'offline' : 'error');
      }
    } finally {
      this.busy = false;
    }
  }

  private newToken() {
    const b = new Uint8Array(32);
    crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }

  private label() {
    const ua = navigator.userAgent;
    if (/iPhone/.test(ua)) return 'iPhone';
    if (/iPad/.test(ua)) return 'iPad';
    if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android-Handy' : 'Android-Tablet';
    if (/Mac/.test(ua)) return 'Mac';
    if (/Windows/.test(ua)) return 'Windows-PC';
    return 'Browser';
  }

  private adopt(token: string) {
    this.token = token;
    write(K_TOKEN, token);
    // alles Lokale einmal hochladen, damit es auf dem anderen Gerät erscheint
    this.dirty = Object.keys(this.subs);
    this.since = 0;
    write(K_SINCE, 0);
    if (this.settings.updatedAt) this.settings = { ...this.settings, dirty: true };
    this.persist();
    return this.syncNow();
  }

  /** Dieses Gerät startet den Sync (neuer Tresor). */
  async ensureVault() {
    if (!cloud) throw new Error('Supabase ist nicht eingerichtet.');
    if (this.token) return;
    const t = this.newToken();
    const { error } = await cloud.rpc('create_vault', { p_token: t, p_label: this.label() });
    if (error) throw error;
    await this.adopt(t);
  }

  async pairCode(): Promise<string> {
    await this.ensureVault();
    const { data, error } = await cloud!.rpc('create_pair_code', { p_token: this.token });
    if (error) throw error;
    return data as string;
  }

  async claim(code: string) {
    if (!cloud) throw new Error('Supabase ist nicht eingerichtet.');
    const { data, error } = await cloud.rpc('claim_pair_code', {
      p_code: code.replace(/[\s-]/g, '').toUpperCase(),
      p_label: this.label(),
    });
    if (error) throw new Error(error.message.includes('invalid_code') ? 'Code ungültig oder abgelaufen.' : error.message);
    await this.adopt(data as string);
  }

  async devices() {
    if (!cloud || !this.token) return [];
    const { data, error } = await cloud.rpc('list_devices', { p_token: this.token });
    if (error) throw error;
    return (data || []) as { id: string; label: string | null; created_at: string; last_seen: string | null; is_current: boolean }[];
  }

  async removeDevice(id: string) {
    const { error } = await cloud!.rpc('remove_device', { p_token: this.token, p_device_id: id });
    if (error) throw error;
  }

  unpair(remote = true) {
    if (remote && cloud && this.token) {
      // eigenes Gerät abmelden, lokale Daten bleiben
      void this.devices().then((d) => {
        const me = d.find((x) => x.is_current);
        if (me) void this.removeDevice(me.id);
      });
    }
    this.token = null;
    try {
      localStorage.removeItem(K_TOKEN);
    } catch {
      /* egal */
    }
    this.set(cloud ? 'unpaired' : 'local');
  }
}

export const store = new Store();

if (typeof window !== 'undefined') {
  window.addEventListener('focus', () => void store.syncNow());
  window.addEventListener('online', () => void store.syncNow());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void store.syncNow();
  });
  setInterval(() => void store.syncNow(), 30_000);
}
