import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { config } from './config.mjs';
import { getUsers } from './api-client.mjs';

const FILE = config.subscribersFile;

function ensureDir() {
  const dir = dirname(FILE);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function load() {
  ensureDir();
  if (!existsSync(FILE)) return {};
  try { return JSON.parse(readFileSync(FILE, 'utf-8')); }
  catch { return {}; }
}

function save(data) {
  ensureDir();
  writeFileSync(FILE, JSON.stringify(data, null, 2), 'utf-8');
}

/** Hash function matching OTK's simpleHash in utils.js */
function simpleHash(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + ch;
    hash = hash & hash;
  }
  return 'h_' + Math.abs(hash).toString(36);
}

/**
 * Try to authenticate user against OTK database
 * Returns { ok, user, error }
 */
export function authenticate(username, password, otkData) {
  const users = getUsers(otkData);
  const hash = simpleHash(password);
  const user = users.find(u => u.username === username && u.passwordHash === hash);
  if (!user) return { ok: false, error: 'Неверный логин или пароль' };
  return { ok: true, user };
}

/** Link Telegram chat to OTK user */
export function linkUser(chatId, otkUser) {
  const subs = load();
  subs[String(chatId)] = {
    chatId,
    otkUserId: otkUser.id,
    otkUsername: otkUser.username,
    fullName: otkUser.fullName,
    role: otkUser.role,
    subscribed: true,
    linkedAt: new Date().toISOString()
  };
  save(subs);
}

/** Unlink Telegram chat */
export function unlinkUser(chatId) {
  const subs = load();
  delete subs[String(chatId)];
  save(subs);
}

/** Get subscriber by Telegram chat ID */
export function getSubscriber(chatId) {
  const subs = load();
  return subs[String(chatId)] || null;
}

/** Get all subscribers */
export function getAllSubscribers() {
  return load();
}

/** Get subscribers by OTK role */
export function getSubscribersByRole(...roles) {
  const subs = load();
  return Object.values(subs).filter(s => s.subscribed && roles.includes(s.role));
}

/** Get subscriber by OTK user ID */
export function getSubscriberByOtkId(otkUserId) {
  const subs = load();
  return Object.values(subs).find(s => s.otkUserId === otkUserId) || null;
}

/** Toggle subscription */
export function setSubscribed(chatId, subscribed) {
  const subs = load();
  const key = String(chatId);
  if (subs[key]) {
    subs[key].subscribed = subscribed;
    save(subs);
    return true;
  }
  return false;
}
