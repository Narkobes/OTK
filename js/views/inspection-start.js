// ===========================================
// inspection-start.js — Начало проверки
// ===========================================

import { getTemplates, getInspections } from '../store.js';
import { escapeHtml } from '../utils.js';
import { navigate } from '../router.js';
import { showToast } from '../components/toast.js';

export function render() {
  const templates = getTemplates({ active: true });
  const inspections = getInspections();

  const options = templates.map(t =>
    `<option value="${t.id}">${escapeHtml(t.name)} (${escapeHtml(t.productType)})</option>`
  ).join('');

  const uniqueContracts = [...new Set(inspections.map(i => i.productInfo?.contractNumber).filter(Boolean))];
  const uniqueSuppliers = [...new Set(inspections.map(i => i.productInfo?.supplier).filter(Boolean))];
  const uniqueManufacturers = [...new Set(inspections.map(i => i.productInfo?.manufacturer).filter(Boolean))];

  const contractDatalist = uniqueContracts.map(c => `<option value="${escapeHtml(c)}">`).join('');
  const supplierDatalist = uniqueSuppliers.map(s => `<option value="${escapeHtml(s)}">`).join('');
  const manufacturerDatalist = uniqueManufacturers.map(m => `<option value="${escapeHtml(m)}">`).join('');

  return `
    <div class="page-header">
      <h1 class="page-header__title">Начать проверку</h1>
    </div>

    ${templates.length === 0
      ? `<div class="empty-state">
           <div class="empty-state__icon">&#128203;</div>
           <div class="empty-state__text">Нет активных шаблонов. Обратитесь к администратору.</div>
         </div>`
      : `
    <div class="card">
      <div class="card__header">
        <h3 class="card__title">Выбор шаблона и данные изделия</h3>
      </div>
      <div class="card__body">
        <div class="form-group">
          <label class="form-group__label form-group__label--required">Шаблон проверки</label>
          <select class="form-input" id="start-template">
            <option value="">— Выберите шаблон —</option>
            ${options}
          </select>
        </div>

        <hr style="margin:16px 0; border:none; border-top:1px solid var(--color-border-light);">

        <div class="form-row">
          <div class="form-group">
            <label class="form-group__label form-group__label--required">Серийный номер</label>
            <input class="form-input" id="start-serial" placeholder="Например: КШ-2026-00142">
          </div>
          <div class="form-group">
            <label class="form-group__label">Номер партии</label>
            <input class="form-input" id="start-batch" placeholder="Например: П-2026-03-015">
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label class="form-group__label">Номер контракта</label>
            <input class="form-input" id="start-contract" list="contracts-list" placeholder="Например: К-2026-0045">
            <datalist id="contracts-list">${contractDatalist}</datalist>
          </div>
          <div class="form-group">
            <label class="form-group__label">Поставщик</label>
            <input class="form-input" id="start-supplier" list="suppliers-list" placeholder="Название компании">
            <datalist id="suppliers-list">${supplierDatalist}</datalist>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label class="form-group__label">Производитель</label>
            <input class="form-input" id="start-manufacturer" list="manufacturers-list" placeholder="Название предприятия">
            <datalist id="manufacturers-list">${manufacturerDatalist}</datalist>
          </div>
          <div class="form-group">
            <label class="form-group__label">DN</label>
            <input class="form-input" id="start-dn" placeholder="50">
          </div>
          <div class="form-group">
            <label class="form-group__label">PN</label>
            <input class="form-input" id="start-pn" placeholder="40">
          </div>
        </div>

        <div style="margin-top:24px;">
          <button class="btn btn--success btn--lg" id="btn-start-inspection">&#10003; Начать проверку</button>
        </div>
      </div>
    </div>
    `}
  `;
}

export function init() {
  const btn = document.getElementById('btn-start-inspection');
  if (!btn) return;

  btn.addEventListener('click', () => {
    const templateId = document.getElementById('start-template').value;
    const serial = document.getElementById('start-serial').value.trim();

    if (!templateId) { showToast('Выберите шаблон проверки', 'error'); return; }
    if (!serial) { showToast('Введите серийный номер', 'error'); return; }

    // Store product info temporarily
    const productInfo = {
      serialNumber: serial,
      batchNumber: document.getElementById('start-batch').value.trim(),
      contractNumber: document.getElementById('start-contract').value.trim(),
      supplier: document.getElementById('start-supplier').value.trim(),
      manufacturer: document.getElementById('start-manufacturer').value.trim(),
      dn: document.getElementById('start-dn').value.trim(),
      pn: document.getElementById('start-pn').value.trim()
    };

    sessionStorage.setItem('otk_start_product', JSON.stringify(productInfo));
    navigate(`/inspect/${templateId}`);
  });
}
