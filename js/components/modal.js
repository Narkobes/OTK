// ===========================================
// modal.js — Модальные окна
// ===========================================

import { escapeHtml } from '../utils.js';

let currentModal = null;

export function showModal({ title, body, confirmText = 'OK', cancelText = 'Отмена', confirmClass = 'btn--primary', onConfirm, onCancel, hideCancel = false }) {
  closeModal();

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal__header">
        <h3 class="modal__title">${escapeHtml(title)}</h3>
        <button class="modal__close" data-action="close">&times;</button>
      </div>
      <div class="modal__body">${body}</div>
      <div class="modal__footer">
        ${hideCancel ? '' : `<button class="btn btn--outline" data-action="cancel">${escapeHtml(cancelText)}</button>`}
        <button class="btn ${confirmClass}" data-action="confirm">${escapeHtml(confirmText)}</button>
      </div>
    </div>
  `;

  overlay.addEventListener('click', (e) => {
    const action = e.target.dataset.action;
    if (action === 'close' || action === 'cancel') {
      closeModal();
      if (onCancel) onCancel();
    } else if (action === 'confirm') {
      if (onConfirm) onConfirm();
      closeModal();
    } else if (e.target === overlay) {
      closeModal();
      if (onCancel) onCancel();
    }
  });

  document.body.appendChild(overlay);
  currentModal = overlay;
}

export function showConfirm(title, message, onConfirm) {
  showModal({
    title,
    body: `<p>${escapeHtml(message)}</p>`,
    confirmText: 'Подтвердить',
    confirmClass: 'btn--danger',
    onConfirm
  });
}

export function showPrompt(title, defaultValue, onConfirm) {
  showModal({
    title,
    body: `<input class="input" id="modal-prompt-input" type="text" value="${escapeHtml(defaultValue || '')}" style="width:100%">`,
    confirmText: 'OK',
    onConfirm: () => {
      const input = document.getElementById('modal-prompt-input');
      const val = input ? input.value : '';
      if (val && val.trim()) onConfirm(val.trim());
    }
  });
  setTimeout(() => {
    const input = document.getElementById('modal-prompt-input');
    if (input) {
      input.focus();
      input.select();
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const val = input.value;
          if (val && val.trim()) {
            closeModal();
            onConfirm(val.trim());
          }
        }
      });
    }
  }, 50);
}

export function closeModal() {
  if (currentModal) {
    currentModal.remove();
    currentModal = null;
  }
}
