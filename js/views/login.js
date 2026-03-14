// ===========================================
// login.js — Экран входа
// ===========================================

import { login } from '../auth.js';
import { navigate } from '../router.js';
import { getSession } from '../store.js';

export function render() {
  // If already logged in, redirect
  if (getSession()) {
    navigate('/dashboard');
    return '';
  }

  return `
    <div class="login-page">
      <div class="login-card">
        <div class="login-card__icon">&#9881;</div>
        <h1 class="login-card__title">Система ОТК</h1>
        <p class="login-card__subtitle">Контроль качества запорной арматуры</p>
        <div class="login-card__error" id="login-error">Неверное имя пользователя или пароль</div>
        <form id="login-form">
          <div class="form-group">
            <label class="form-group__label" for="login-username">Пользователь</label>
            <input class="form-input" type="text" id="login-username" autocomplete="username" placeholder="Введите логин" required>
          </div>
          <div class="form-group">
            <label class="form-group__label" for="login-password">Пароль</label>
            <input class="form-input" type="password" id="login-password" autocomplete="current-password" placeholder="Введите пароль" required>
          </div>
          <button type="submit" class="btn btn--primary btn--block btn--lg" style="margin-top: 16px;">Войти</button>
        </form>
      </div>
    </div>
  `;
}

export function init() {
  const form = document.getElementById('login-form');
  if (!form) return;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;
    const errorEl = document.getElementById('login-error');

    const session = login(username, password);
    if (session) {
      navigate('/dashboard');
    } else {
      errorEl.classList.add('login-card__error--visible');
      document.getElementById('login-password').value = '';
    }
  });
}
