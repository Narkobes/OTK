// ===========================================
// auth.js — Авторизация и управление сессией
// ===========================================

import { getUsers, getSession, setSession, clearSession, saveUser } from './store.js';
import { simpleHash } from './utils.js';
import { navigate } from './router.js';

export function login(username, password) {
  const users = getUsers();
  const hash = simpleHash(password);
  const user = users.find(u => u.username === username && u.passwordHash === hash && u.active !== false);
  if (!user) return null;

  const session = {
    userId: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    loginAt: new Date().toISOString()
  };
  setSession(session);
  return session;
}

export function logout() {
  clearSession();
  navigate('/login');
}

export function getCurrentUser() {
  return getSession();
}

export function requireAuth() {
  const session = getSession();
  if (!session) {
    navigate('/login');
    return null;
  }
  return session;
}

export function isAdmin() {
  const session = getSession();
  return session && session.role === 'admin';
}

export function isInspector() {
  const session = getSession();
  return session && session.role === 'inspector';
}

export function isSales() {
  const session = getSession();
  return session && session.role === 'sales';
}

export function isVed() {
  const session = getSession();
  return session && session.role === 'ved';
}

export function isSuperuser() {
  const session = getSession();
  return session && session.role === 'superuser';
}

/** admin or ved — roles that manage templates/orders/users */
export function isAdminLike() {
  const session = getSession();
  return session && (session.role === 'admin' || session.role === 'ved' || session.role === 'superuser');
}

export function changePassword(oldPassword, newPassword) {
  const session = getSession();
  if (!session) return { ok: false, error: 'Нет сессии' };
  const users = getUsers();
  const user = users.find(u => u.id === session.userId);
  if (!user) return { ok: false, error: 'Пользователь не найден' };
  if (user.passwordHash !== simpleHash(oldPassword)) return { ok: false, error: 'Неверный текущий пароль' };
  if (newPassword.length < 4) return { ok: false, error: 'Минимум 4 символа' };
  user.passwordHash = simpleHash(newPassword);
  saveUser(user);
  return { ok: true };
}

/** Returns 'otk' for admin, 'ved' for VED, null for others */
export function getUserDepartment() {
  const session = getSession();
  if (!session) return null;
  if (session.role === 'admin') return 'otk';
  if (session.role === 'ved') return 'ved';
  return null;
}
