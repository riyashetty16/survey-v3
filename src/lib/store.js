// Frontend-only storage. Everything lives in this browser's localStorage.
// This file is the single swap point: replace the functions below with API calls
// when a backend exists. Nothing else in the app touches localStorage directly.
import { DEFAULT_SETTINGS } from '../config.js';

const K = {
  responses: 'arys_v3_responses',
  contacts: 'arys_v3_contacts',
  archive: 'arys_v3_archive',
  settings: 'arys_v3_settings',
  draft: 'arys_v3_draft',
  done: 'arys_v3_done',
  starts: 'arys_v3_starts',
  device: 'arys_v3_device',
};

const read = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: survey keeps working in memory */
  }
};

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function getDeviceId() {
  let id = read(K.device, null);
  if (!id) {
    id = uid();
    write(K.device, id);
  }
  return id;
}

export function getSettings() {
  const s = read(K.settings, {});
  return { ...DEFAULT_SETTINGS, ...s, values: { ...DEFAULT_SETTINGS.values, ...(s.values || {}) } };
}
export const saveSettings = (s) => write(K.settings, s);

export const getResponses = () => read(K.responses, []);
export function upsertResponse(r) {
  const all = getResponses();
  const i = all.findIndex((x) => x.id === r.id);
  if (i >= 0) all[i] = r;
  else all.push(r);
  write(K.responses, all);
}

export const getContacts = () => read(K.contacts, []);
export function saveContact(c) {
  const all = getContacts().filter((x) => x.responseId !== c.responseId);
  all.push(c);
  write(K.contacts, all);
}
export const phoneTaken = (phone, responseId) =>
  getContacts().some((c) => c.phone && c.phone === phone && c.responseId !== responseId);

export const getDraftId = () => read(K.draft, null);
export const setDraftId = (id) => write(K.draft, id);
export const isDone = () => !!read(K.done, null);
export const markDone = (id) => write(K.done, id);

// Rate limit: max 5 new starts per device per hour.
export function canStart() {
  const now = Date.now();
  const recent = read(K.starts, []).filter((t) => now - t < 3600000);
  return recent.length < 5;
}
export function noteStart() {
  const now = Date.now();
  write(K.starts, [...read(K.starts, []).filter((t) => now - t < 3600000), now]);
}

// Archive current responses (keeps them, clears the live table).
export function archiveResponses() {
  const live = getResponses();
  const arch = read(K.archive, []);
  const stamp = new Date().toISOString();
  write(K.archive, [...arch, ...live.map((r) => ({ ...r, archivedAt: stamp }))]);
  write(K.responses, []);
  return live.length;
}
export const getArchiveCount = () => read(K.archive, []).length;
export const getArchive = () => read(K.archive, []);
