// ===========================================
// seed.js — Гарантия аккаунта админа
// ===========================================

import { getUsers, saveUser } from './store.js';
import { simpleHash } from './utils.js';

export function seedIfNeeded() {
  const users = getUsers();
  let didSeed = false;

  // Guarantee admin account exists (don't overwrite password if admin already exists)
  const admin = users.find(u => u.username === 'admin');
  if (!admin) {
    saveUser({
      id: 'usr_admin',
      username: 'admin',
      passwordHash: simpleHash('131313'),
      fullName: 'Администратор',
      role: 'admin',
      active: true,
      _updatedAt: new Date().toISOString()
    });
    didSeed = true;
  } else if (admin.active === false) {
    saveUser({ id: admin.id, active: true, _updatedAt: new Date().toISOString() });
    didSeed = true;
  }

  // Guarantee superuser account exists (don't overwrite password if already exists)
  const su = users.find(u => u.username === 'superuser');
  if (!su) {
    saveUser({
      id: 'usr_superuser',
      username: 'superuser',
      passwordHash: simpleHash('13131313131313131313131313'),
      fullName: 'Суперпользователь',
      role: 'superuser',
      active: true,
      _updatedAt: new Date().toISOString()
    });
    didSeed = true;
  } else if (su.active === false || su.role !== 'superuser') {
    saveUser({ id: su.id, active: true, role: 'superuser', _updatedAt: new Date().toISOString() });
    didSeed = true;
  }

  return didSeed;
}
