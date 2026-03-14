// ===========================================
// users.js — Управление пользователями (Админ)
// ===========================================

import { getUsers, saveUser, deleteUser } from '../store.js';
import { escapeHtml, formatDate, simpleHash, generateId } from '../utils.js';
import { getCurrentUser, isAdmin, isVed, isSuperuser } from '../auth.js';
import { showModal, showConfirm } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { navigate } from '../router.js';

export function render() {
  const allUsers = getUsers();
  const currentUser = getCurrentUser();
  const admin = isAdmin();
  const ved = isVed();
  const su = isSuperuser();

  // Filter users by role visibility
  let users = allUsers;
  if (ved) {
    users = users.filter(u => u.role === 'ved');
  } else if (!su) {
    // Обычный admin не видит superuser
    users = users.filter(u => u.role !== 'superuser');
  }

  const rows = users.map(u => {
    const isMe = u.id === currentUser.userId;
    const roleBadge = u.role === 'superuser'
      ? '<span class="badge badge--info" style="background:#FEF3C7; color:#92400E;">Суперпользователь</span>'
      : u.role === 'admin'
        ? '<span class="badge badge--info">Администратор</span>'
        : u.role === 'sales'
          ? '<span class="badge badge--warning">Отдел продаж</span>'
          : u.role === 'ved'
            ? '<span class="badge badge--neutral" style="background:#F3E8FF; color:#7C3AED;">ВЭД</span>'
            : '<span class="badge badge--neutral">Инспектор</span>';
    const statusBadge = u.active !== false
      ? '<span class="badge badge--pass">Активен</span>'
      : '<span class="badge badge--fail">Заблокирован</span>';

    const showActions = admin || ved || su;

    return `
      <tr>
        <td>${escapeHtml(u.username)}</td>
        <td>${escapeHtml(u.fullName)}</td>
        <td>${roleBadge}</td>
        <td>${statusBadge}</td>
        <td>${formatDate(u.createdAt)}</td>
        <td>
          ${showActions ? `<div class="row-menu">
            <button class="row-menu__trigger" data-row-menu-toggle title="Действия">&#8942;</button>
            <div class="row-menu__dropdown" style="display:none;">
              <button class="row-menu__item" data-action="edit" data-id="${u.id}">&#9998; Редактировать</button>
              ${!isMe ? `<button class="row-menu__item" data-action="toggle-active" data-id="${u.id}" data-active="${u.active !== false}">${u.active !== false ? '&#128683; Заблокировать' : '&#9989; Разблокировать'}</button>` : ''}
              ${!isMe ? `<button class="row-menu__item row-menu__item--danger" data-action="delete" data-id="${u.id}" data-name="${escapeHtml(u.fullName)}">&#128465; Удалить</button>` : ''}
            </div>
          </div>` : ''}
        </td>
      </tr>
    `;
  }).join('');

  return `
    <div class="page-header">
      <h1 class="page-header__title">Пользователи</h1>
      <div class="page-header__actions">
        <button class="btn btn--primary" id="btn-add-user">+ Добавить пользователя</button>
      </div>
    </div>

    <div class="table-wrap">
      <table class="table" id="users-table">
        <thead>
          <tr>
            <th>Логин</th>
            <th>ФИО</th>
            <th>Роль</th>
            <th>Статус</th>
            <th>Создан</th>
            <th>Действия</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function showUserForm(user) {
  const isEdit = !!user;
  const title = isEdit ? 'Редактирование пользователя' : 'Новый пользователь';

  showModal({
    title,
    body: `
      <div class="form-group">
        <label class="form-group__label form-group__label--required">Логин</label>
        <input class="form-input" id="user-username" value="${escapeHtml(user?.username || '')}" ${isEdit ? 'disabled' : ''} autocomplete="off">
      </div>
      <div class="form-group">
        <label class="form-group__label form-group__label--required">ФИО</label>
        <input class="form-input" id="user-fullname" value="${escapeHtml(user?.fullName || '')}" autocomplete="off">
      </div>
      <div class="form-group">
        <label class="form-group__label">${isEdit ? 'Новый пароль (оставьте пустым)' : 'Пароль'}</label>
        <div style="position:relative;">
          <input class="form-input" type="text" id="user-password" autocomplete="new-password" style="padding-right:40px;">
          <button type="button" id="toggle-password-vis" style="position:absolute;right:8px;top:50%;transform:translateY(-50%);background:none;border:none;cursor:pointer;font-size:1.2em;" title="Показать/скрыть пароль">&#128065;</button>
        </div>
      </div>
      <div class="form-group">
        <label class="form-group__label">Роль</label>
        <select class="form-input" id="user-role">
          ${isVed() ? `
            <option value="ved" selected>Отдел ВЭД</option>
          ` : isSuperuser() ? `
            <option value="inspector" ${user?.role === 'inspector' ? 'selected' : ''}>Инспектор ОТК</option>
            <option value="admin" ${user?.role === 'admin' ? 'selected' : ''}>Администратор</option>
            <option value="sales" ${user?.role === 'sales' ? 'selected' : ''}>Отдел продаж</option>
            <option value="ved" ${user?.role === 'ved' ? 'selected' : ''}>Отдел ВЭД</option>
            <option value="superuser" ${user?.role === 'superuser' ? 'selected' : ''}>Суперпользователь</option>
          ` : `
            <option value="inspector" ${user?.role === 'inspector' ? 'selected' : ''}>Инспектор ОТК</option>
            <option value="sales" ${user?.role === 'sales' ? 'selected' : ''}>Отдел продаж</option>
            <option value="ved" ${user?.role === 'ved' ? 'selected' : ''}>Отдел ВЭД</option>
          `}
        </select>
      </div>
    `,
    confirmText: isEdit ? 'Сохранить' : 'Создать',
    onConfirm: () => {
      const username = document.getElementById('user-username').value.trim();
      const fullName = document.getElementById('user-fullname').value.trim();
      const password = document.getElementById('user-password').value;
      const role = document.getElementById('user-role').value;

      if (!fullName) { showToast('Введите ФИО', 'error'); return; }
      if (!isEdit && !username) { showToast('Введите логин', 'error'); return; }
      if (!isEdit && !password) { showToast('Введите пароль', 'error'); return; }

      if (isEdit) {
        const updates = { id: user.id, fullName, role };
        if (password) updates.passwordHash = simpleHash(password);
        saveUser(updates);
        showToast('Пользователь обновлён', 'success');
      } else {
        saveUser({
          id: generateId('usr'),
          username,
          fullName,
          passwordHash: simpleHash(password),
          role,
          active: true,
          createdAt: new Date().toISOString()
        });
        showToast('Пользователь создан', 'success');
      }
      navigate('/users');
    }
  });

  // Кнопка показать/скрыть пароль
  document.getElementById('toggle-password-vis')?.addEventListener('click', () => {
    const inp = document.getElementById('user-password');
    if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
  });
}

export function init() {
  document.getElementById('btn-add-user')?.addEventListener('click', () => showUserForm(null));

  document.getElementById('users-table')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;

    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === 'edit') {
      const user = getUsers().find(u => u.id === id);
      if (user) showUserForm(user);
    } else if (action === 'toggle-active') {
      const user = getUsers().find(u => u.id === id);
      if (user) {
        saveUser({ id: user.id, active: user.active === false });
        showToast(user.active === false ? 'Пользователь активирован' : 'Пользователь заблокирован', 'success');
        navigate('/users');
      }
    } else if (action === 'delete') {
      showConfirm('Удаление', `Удалить пользователя "${btn.dataset.name}"?`, () => {
        deleteUser(id);
        showToast('Пользователь удалён', 'success');
        navigate('/users');
      });
    }
  });
}
