#!/usr/bin/env node
// ===========================================
// seed-server.mjs — Масштабный генератор тестовых данных
// Запуск: node seed-server.mjs
// Отправляет данные через POST /api/sync.php
// ===========================================

const API_URL = process.env.OTK_API_URL || 'http://otk-test.sqwr.ru';

// ========== Утилиты ==========
let idCounter = 0;
function generateId(prefix) {
  idCounter++;
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).substring(2, 8);
  return `${prefix}_${ts}${rnd}${idCounter}`;
}

function simpleHash(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + ch;
    hash = hash & hash;
  }
  return 'h_' + Math.abs(hash).toString(36);
}

function randomDateWithin(daysBack) {
  const d = new Date();
  d.setDate(d.getDate() - Math.floor(Math.random() * daysBack));
  d.setHours(8 + Math.floor(Math.random() * 10), Math.floor(Math.random() * 60));
  return d.toISOString();
}

function deadlineFrom(dateStr, minDays, maxDays) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + minDays + Math.floor(Math.random() * (maxDays - minDays)));
  return d.toISOString();
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function randInt(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }

const now = new Date().toISOString();

console.log('╔══════════════════════════════════════════╗');
console.log('║   OTK — Генератор тестовых данных        ║');
console.log('╚══════════════════════════════════════════╝');
console.log(`API: ${API_URL}`);
console.log('');

// ====================================================
// 1. ПОЛЬЗОВАТЕЛИ (15 шт.)
// ====================================================
console.log('📋 Шаг 1: Создание пользователей...');

const PASSWORD = simpleHash('test123');

const users = [
  // Admin (3)
  { id: 'usr_seed_admin1', username: 'admin_petrov', fullName: 'Петров Алексей Сергеевич', role: 'admin', department: 'otk' },
  { id: 'usr_seed_admin2', username: 'admin_sidorova', fullName: 'Сидорова Мария Ивановна', role: 'admin', department: 'otk' },
  { id: 'usr_seed_admin3', username: 'admin_kozlov', fullName: 'Козлов Дмитрий Павлович', role: 'admin', department: 'otk' },
  // Inspector (3)
  { id: 'usr_seed_insp1', username: 'insp_ivanov', fullName: 'Иванов Николай Андреевич', role: 'inspector', department: 'otk' },
  { id: 'usr_seed_insp2', username: 'insp_smirnova', fullName: 'Смирнова Ольга Дмитриевна', role: 'inspector', department: 'otk' },
  { id: 'usr_seed_insp3', username: 'insp_volkov', fullName: 'Волков Артём Викторович', role: 'inspector', department: 'otk' },
  // VED (3)
  { id: 'usr_seed_ved1', username: 'ved_kuznetsov', fullName: 'Кузнецов Виктор Алексеевич', role: 'ved', department: 'ved' },
  { id: 'usr_seed_ved2', username: 'ved_morozova', fullName: 'Морозова Анна Петровна', role: 'ved', department: 'ved' },
  { id: 'usr_seed_ved3', username: 'ved_lebedev', fullName: 'Лебедев Сергей Николаевич', role: 'ved', department: 'ved' },
  // Sales (3)
  { id: 'usr_seed_sales1', username: 'sales_fedorov', fullName: 'Фёдоров Андрей Игоревич', role: 'sales', department: 'otk' },
  { id: 'usr_seed_sales2', username: 'sales_egorova', fullName: 'Егорова Татьяна Сергеевна', role: 'sales', department: 'otk' },
  { id: 'usr_seed_sales3', username: 'sales_popov', fullName: 'Попов Константин Юрьевич', role: 'sales', department: 'ved' },
  // Superuser (2)
  { id: 'usr_seed_super1', username: 'super_director', fullName: 'Директоров Иван Петрович', role: 'superuser' },
  { id: 'usr_seed_super2', username: 'super_glavinzh', fullName: 'Главинженеров Пётр Семёнович', role: 'superuser' },
].map(u => ({
  ...u,
  passwordHash: PASSWORD,
  active: true,
  createdAt: now,
  _updatedAt: now
}));

console.log(`  ✅ ${users.length} пользователей (пароль: test123)`);

// ====================================================
// 2. ШАБЛОНЫ (100 шт.)
// ====================================================
console.log('📋 Шаг 2: Создание 100 шаблонов...');

const checkTypeParams = {
  geometry: [
    { name: 'DN (номинальный диаметр)', unit: 'мм', inputType: 'number', nominal: 100, tolerancePlus: 2, toleranceMinus: 2, required: true },
    { name: 'PN (номинальное давление)', unit: 'МПа', inputType: 'number', nominal: 1.6, tolerancePlus: 0.1, toleranceMinus: 0.1, required: true },
    { name: 'Строительная длина', unit: 'мм', inputType: 'number', nominal: 230, tolerancePlus: 3, toleranceMinus: 3, required: true },
    { name: 'Масса', unit: 'кг', inputType: 'number', nominal: 15.5, tolerancePlus: 1, toleranceMinus: 1, required: true },
    { name: 'Диаметр фланца', unit: 'мм', inputType: 'number', nominal: 220, tolerancePlus: 2, toleranceMinus: 2, required: false },
    { name: 'Высота', unit: 'мм', inputType: 'number', nominal: 350, tolerancePlus: 5, toleranceMinus: 5, required: false },
  ],
  hydro: [
    { name: 'Давление испытания корпуса', unit: 'МПа', inputType: 'number', nominal: 2.4, tolerancePlus: 0.2, toleranceMinus: 0, required: true },
    { name: 'Давление испытания затвора', unit: 'МПа', inputType: 'number', nominal: 1.76, tolerancePlus: 0.2, toleranceMinus: 0, required: true },
    { name: 'Время выдержки', unit: 'сек', inputType: 'number', nominal: 60, tolerancePlus: 10, toleranceMinus: 0, required: true },
    { name: 'Течь через корпус', unit: '', inputType: 'boolean', nominal: false, required: true },
    { name: 'Течь через затвор', unit: '', inputType: 'boolean', nominal: false, required: true },
    { name: 'Давление воздушное', unit: 'МПа', inputType: 'number', nominal: 0.6, tolerancePlus: 0.1, toleranceMinus: 0, required: false },
  ],
  visual: [
    { name: 'Качество покрытия', unit: '', inputType: 'select', options: ['Отлично', 'Хорошо', 'Удовлетворительно', 'Неудовлетворительно'], acceptableValues: ['Отлично', 'Хорошо', 'Удовлетворительно'], required: true },
    { name: 'Наличие маркировки', unit: '', inputType: 'boolean', nominal: true, required: true },
    { name: 'Комплектность', unit: '', inputType: 'boolean', nominal: true, required: true },
    { name: 'Дефекты поверхности', unit: '', inputType: 'text', required: false },
    { name: 'Состояние резьбы', unit: '', inputType: 'select', options: ['Норма', 'Забоины', 'Коррозия', 'Срыв'], acceptableValues: ['Норма'], required: false },
  ],
  functional: [
    { name: 'Крутящий момент', unit: 'Н·м', inputType: 'number', nominal: 45, tolerancePlus: 5, toleranceMinus: 5, required: true },
    { name: 'Полный ход', unit: 'мм', inputType: 'number', nominal: 90, tolerancePlus: 2, toleranceMinus: 2, required: true },
    { name: 'Время открытия', unit: 'сек', inputType: 'number', nominal: 15, tolerancePlus: 5, toleranceMinus: 0, required: true },
    { name: 'Работа привода', unit: '', inputType: 'boolean', nominal: true, required: true },
    { name: 'Ход штока', unit: 'мм', inputType: 'number', nominal: 50, tolerancePlus: 3, toleranceMinus: 3, required: false },
  ],
  ppi: [
    { name: 'Визуальный осмотр упаковки', unit: '', inputType: 'select', options: ['Без повреждений', 'Незначительные дефекты', 'Повреждена'], acceptableValues: ['Без повреждений', 'Незначительные дефекты'], required: true },
    { name: 'Целостность упаковки', unit: '', inputType: 'boolean', nominal: true, required: true },
    { name: 'Соответствие маркировки', unit: '', inputType: 'boolean', nominal: true, required: true },
    { name: 'Наличие документации', unit: '', inputType: 'boolean', nominal: true, required: true },
    { name: 'Проверка количества', unit: 'шт', inputType: 'number', nominal: 10, tolerancePlus: 0, toleranceMinus: 0, required: true },
    { name: 'Масса брутто', unit: 'кг', inputType: 'number', nominal: 250, tolerancePlus: 15, toleranceMinus: 15, required: true },
  ]
};

const sectionNames = {
  geometry: 'Геометрия', hydro: 'Гидроиспытания', visual: 'Визуальный контроль',
  functional: 'Функциональные испытания', ppi: 'Предпогрузочная инспекция (ППИ)'
};

function buildSections(checkTypes) {
  return checkTypes.map(ct => {
    const allParams = checkTypeParams[ct] || [];
    // Берём 3-6 параметров из доступных
    const count = Math.min(allParams.length, randInt(3, 6));
    const params = allParams.slice(0, count).map(p => ({
      id: generateId('par'),
      ...p,
      sortOrder: 0
    }));
    return {
      id: generateId('sec'),
      name: sectionNames[ct] || ct,
      checkType: ct,
      parameters: params
    };
  });
}

function createTemplate(data, department, creatorId) {
  return {
    id: generateId('tpl'),
    name: data.name,
    productType: data.productType,
    articleId: data.articleId,
    supplier: data.supplier,
    department,
    sections: buildSections(data.checkTypes),
    active: true,
    version: 1,
    folderId: null,
    sortOrder: 0,
    createdBy: creatorId,
    createdAt: randomDateWithin(90),
    updatedAt: now,
    _updatedAt: now
  };
}

// --- 30 ОТК шаблонов ---
const otkTemplateData = [
  { name: 'Задвижка клиновая DN50 PN25', productType: 'Задвижка', articleId: 'ZK-50-25', supplier: 'ПАО ЧЗЭМ', checkTypes: ['geometry','hydro','visual'] },
  { name: 'Задвижка клиновая DN100 PN25', productType: 'Задвижка', articleId: 'ZK-100-25', supplier: 'ПАО ЧЗЭМ', checkTypes: ['geometry','hydro','visual'] },
  { name: 'Задвижка клиновая DN150 PN16', productType: 'Задвижка', articleId: 'ZK-150-16', supplier: 'ПАО ЧЗЭМ', checkTypes: ['geometry','hydro','visual'] },
  { name: 'Задвижка шиберная DN200 PN25', productType: 'Задвижка', articleId: 'ZSh-200-25', supplier: 'ООО ЛДМ', checkTypes: ['geometry','hydro','visual','functional'] },
  { name: 'Задвижка параллельная DN300 PN40', productType: 'Задвижка', articleId: 'ZP-300-40', supplier: 'ООО ЛДМ', checkTypes: ['geometry','hydro'] },
  { name: 'Кран шаровой DN25 PN40', productType: 'Кран шаровой', articleId: 'KSh-25-40', supplier: 'ООО Армалит', checkTypes: ['geometry','hydro','functional'] },
  { name: 'Кран шаровой DN50 PN16', productType: 'Кран шаровой', articleId: 'KSh-50-16', supplier: 'ООО Армалит', checkTypes: ['geometry','hydro','functional'] },
  { name: 'Кран шаровой DN80 PN25', productType: 'Кран шаровой', articleId: 'KSh-80-25', supplier: 'АО Алсо', checkTypes: ['geometry','hydro','functional'] },
  { name: 'Кран шаровой DN100 PN16 с приводом', productType: 'Кран шаровой', articleId: 'KSh-100-16-EP', supplier: 'АО Алсо', checkTypes: ['geometry','hydro','functional'] },
  { name: 'Кран шаровой DN150 PN25 цельнос.', productType: 'Кран шаровой', articleId: 'KSh-150-25-C', supplier: 'ООО Армалит', checkTypes: ['geometry','hydro'] },
  { name: 'Затвор дисковый DN100 PN10', productType: 'Затвор', articleId: 'ZD-100-10', supplier: 'ООО Данфосс', checkTypes: ['geometry','visual','functional'] },
  { name: 'Затвор дисковый DN150 PN16', productType: 'Затвор', articleId: 'ZD-150-16', supplier: 'ООО Данфосс', checkTypes: ['geometry','visual','functional'] },
  { name: 'Затвор дисковый DN200 PN10 EPDM', productType: 'Затвор', articleId: 'ZD-200-10-E', supplier: 'ООО Данфосс', checkTypes: ['geometry','visual'] },
  { name: 'Клапан обратный DN32 PN16', productType: 'Клапан', articleId: 'KO-32-16', supplier: 'АО БАЗ', checkTypes: ['geometry','hydro'] },
  { name: 'Клапан обратный DN50 PN25', productType: 'Клапан', articleId: 'KO-50-25', supplier: 'АО БАЗ', checkTypes: ['geometry','hydro'] },
  { name: 'Клапан предохранительный DN50 PN40', productType: 'Клапан', articleId: 'KP-50-40', supplier: 'АО БАЗ', checkTypes: ['geometry','hydro','functional'] },
  { name: 'Клапан регулирующий DN80 PN25', productType: 'Клапан', articleId: 'KR-80-25', supplier: 'Emerson Fisher', checkTypes: ['geometry','hydro','functional'] },
  { name: 'Фланец воротниковый DN100 PN16', productType: 'Фланец', articleId: 'FV-100-16', supplier: 'ООО Метизы', checkTypes: ['geometry','visual'] },
  { name: 'Фланец плоский DN150 PN10', productType: 'Фланец', articleId: 'FP-150-10', supplier: 'ООО Метизы', checkTypes: ['geometry','visual'] },
  { name: 'Компенсатор сильфонный DN80 PN25', productType: 'Компенсатор', articleId: 'KS-80-25', supplier: 'ЗАО Компенсатор', checkTypes: ['geometry','hydro','visual'] },
  { name: 'Компенсатор сильфонный DN100 PN16', productType: 'Компенсатор', articleId: 'KS-100-16', supplier: 'ЗАО Компенсатор', checkTypes: ['geometry','hydro'] },
  { name: 'Электропривод АУМА SA07.6', productType: 'Электропривод', articleId: 'EP-SA076', supplier: 'AUMA GmbH', checkTypes: ['visual','functional'] },
  { name: 'Электропривод АУМА SA10.2', productType: 'Электропривод', articleId: 'EP-SA102', supplier: 'AUMA GmbH', checkTypes: ['visual','functional'] },
  { name: 'Электропривод Rotork IQ10', productType: 'Электропривод', articleId: 'EP-IQ10', supplier: 'Rotork plc', checkTypes: ['visual','functional'] },
  { name: 'Обратный клапан пружинный DN65', productType: 'Клапан', articleId: 'OKP-65-16', supplier: 'ООО Тепломаш', checkTypes: ['geometry','hydro'] },
  { name: 'Задвижка чугунная DN200 PN10', productType: 'Задвижка', articleId: 'ZCh-200-10', supplier: 'ООО Водоприбор', checkTypes: ['geometry','hydro','visual'] },
  { name: 'Кран трёхходовой DN25 PN40', productType: 'Кран шаровой', articleId: 'K3-25-40', supplier: 'ООО Армалит', checkTypes: ['geometry','hydro','functional'] },
  { name: 'Клапан запорный DN15 PN160', productType: 'Клапан', articleId: 'KZ-15-160', supplier: 'АО Курган.арм.', checkTypes: ['geometry','hydro'] },
  { name: 'Задвижка стальная DN400 PN25', productType: 'Задвижка', articleId: 'ZS-400-25', supplier: 'ПАО ЧЗЭМ', checkTypes: ['geometry','hydro','visual','functional'] },
  { name: 'Отвод 90° DN100 PN25', productType: 'Отвод', articleId: 'O90-100-25', supplier: 'ООО Метизы', checkTypes: ['geometry','visual'] },
];

// --- 30 ВЭД шаблонов ---
const vedTemplateData = [
  { name: 'ППИ Задвижки (Китай) DN50-100', productType: 'Задвижка', articleId: 'PPi-ZK-CN-1', supplier: 'Shanghai Valve Co.', checkTypes: ['ppi','visual'] },
  { name: 'ППИ Задвижки (Китай) DN150-300', productType: 'Задвижка', articleId: 'PPi-ZK-CN-2', supplier: 'Shanghai Valve Co.', checkTypes: ['ppi','visual','geometry'] },
  { name: 'ППИ Задвижки (Китай) DN400+', productType: 'Задвижка', articleId: 'PPi-ZK-CN-3', supplier: 'Tianjin Tanggu Valve', checkTypes: ['ppi','visual','geometry'] },
  { name: 'ППИ Краны шаровые (Турция)', productType: 'Кран шаровой', articleId: 'PPi-KS-TR-1', supplier: 'Vana Sanayi A.S.', checkTypes: ['ppi','visual'] },
  { name: 'ППИ Краны шаровые (Италия)', productType: 'Кран шаровой', articleId: 'PPi-KS-IT-1', supplier: 'Valpres SpA', checkTypes: ['ppi','visual','functional'] },
  { name: 'ППИ Затворы (Италия)', productType: 'Затвор', articleId: 'PPi-ZT-IT-1', supplier: 'Socla SpA', checkTypes: ['ppi','visual','geometry'] },
  { name: 'ППИ Затворы (Корея)', productType: 'Затвор', articleId: 'PPi-ZT-KR-1', supplier: 'Haitima Korea', checkTypes: ['ppi','visual'] },
  { name: 'ППИ Фитинги (Индия)', productType: 'Фитинги', articleId: 'PPi-FT-IN-1', supplier: 'Jindal Pipes Ltd', checkTypes: ['ppi','visual'] },
  { name: 'ППИ Фитинги (Китай)', productType: 'Фитинги', articleId: 'PPi-FT-CN-1', supplier: 'Hebei Shengtian', checkTypes: ['ppi','visual','geometry'] },
  { name: 'ППИ Фланцы (Корея)', productType: 'Фланец', articleId: 'PPi-FL-KR-1', supplier: 'Korea Flange Co.', checkTypes: ['ppi','geometry'] },
  { name: 'ППИ Фланцы (Индия)', productType: 'Фланец', articleId: 'PPi-FL-IN-1', supplier: 'Rathi Flange', checkTypes: ['ppi','geometry','visual'] },
  { name: 'ППИ Трубы бесшовные (Китай)', productType: 'Трубы', articleId: 'PPi-TB-CN-1', supplier: 'Baosteel Group', checkTypes: ['ppi','geometry','visual'] },
  { name: 'ППИ Трубы сварные (Турция)', productType: 'Трубы', articleId: 'PPi-TS-TR-1', supplier: 'Borusan Mannesmann', checkTypes: ['ppi','geometry'] },
  { name: 'ППИ Трубы нержавеющие (Индия)', productType: 'Трубы', articleId: 'PPi-TN-IN-1', supplier: 'Ratnamani Metals', checkTypes: ['ppi','geometry','visual'] },
  { name: 'ППИ Насосы (Германия)', productType: 'Насос', articleId: 'PPi-NC-DE-1', supplier: 'KSB SE', checkTypes: ['ppi','visual','functional'] },
  { name: 'ППИ Насосы (Италия)', productType: 'Насос', articleId: 'PPi-NC-IT-1', supplier: 'Pedrollo SpA', checkTypes: ['ppi','visual'] },
  { name: 'ППИ Электроприводы (Чехия)', productType: 'Электропривод', articleId: 'PPi-EP-CZ-1', supplier: 'Rotork CZ s.r.o.', checkTypes: ['ppi','visual','functional'] },
  { name: 'ППИ Электроприводы (Германия)', productType: 'Электропривод', articleId: 'PPi-EP-DE-1', supplier: 'AUMA Riester GmbH', checkTypes: ['ppi','visual','functional'] },
  { name: 'ППИ Компенсаторы (Турция)', productType: 'Компенсатор', articleId: 'PPi-KR-TR-1', supplier: 'Macoga Turkey', checkTypes: ['ppi','geometry','visual'] },
  { name: 'ППИ Компенсаторы (Китай)', productType: 'Компенсатор', articleId: 'PPi-KR-CN-1', supplier: 'Henan Shunying', checkTypes: ['ppi','geometry'] },
  { name: 'ППИ Прокладки (Корея)', productType: 'Прокладки', articleId: 'PPi-PR-KR-1', supplier: 'Donit Tesnit Korea', checkTypes: ['ppi','visual'] },
  { name: 'ППИ Прокладки (Италия)', productType: 'Прокладки', articleId: 'PPi-PR-IT-1', supplier: 'Flexitallic SpA', checkTypes: ['ppi','visual'] },
  { name: 'ППИ Метизы болтовые (Китай)', productType: 'Метизы', articleId: 'PPi-MB-CN-1', supplier: 'Ningbo Fastener', checkTypes: ['ppi','geometry','visual'] },
  { name: 'ППИ Метизы шпильки (Индия)', productType: 'Метизы', articleId: 'PPi-MS-IN-1', supplier: 'Unbrako India', checkTypes: ['ppi','geometry'] },
  { name: 'ППИ Регулирующие клапаны (Германия)', productType: 'Клапан', articleId: 'PPi-RK-DE-1', supplier: 'Samson AG', checkTypes: ['ppi','visual','functional'] },
  { name: 'ППИ Предохранительные клапаны (Корея)', productType: 'Клапан', articleId: 'PPi-PK-KR-1', supplier: 'Kunkle Korea', checkTypes: ['ppi','visual'] },
  { name: 'ППИ Запорные вентили (Китай)', productType: 'Вентиль', articleId: 'PPi-ZV-CN-1', supplier: 'Wenzhou Weike', checkTypes: ['ppi','visual','geometry'] },
  { name: 'ППИ Обратные клапаны (Турция)', productType: 'Клапан', articleId: 'PPi-OK-TR-1', supplier: 'KARSU Valve', checkTypes: ['ppi','visual'] },
  { name: 'ППИ Манометры (Германия)', productType: 'КИП', articleId: 'PPi-MN-DE-1', supplier: 'WIKA Alexander', checkTypes: ['ppi','visual'] },
  { name: 'ППИ Датчики давления (Швейцария)', productType: 'КИП', articleId: 'PPi-DD-CH-1', supplier: 'Endress+Hauser', checkTypes: ['ppi','visual'] },
];

// --- 20 быстрых инспекторских ---
const inspTemplateData = [
  { name: 'Быстрая проверка задвижки DN50', productType: 'Задвижка', articleId: 'QC-ZK-50', supplier: 'Универсальный', checkTypes: ['visual','geometry'] },
  { name: 'Быстрая проверка задвижки DN100', productType: 'Задвижка', articleId: 'QC-ZK-100', supplier: 'Универсальный', checkTypes: ['visual','geometry'] },
  { name: 'Быстрая проверка крана DN25', productType: 'Кран шаровой', articleId: 'QC-KS-25', supplier: 'Универсальный', checkTypes: ['visual','functional'] },
  { name: 'Быстрая проверка крана DN50', productType: 'Кран шаровой', articleId: 'QC-KS-50', supplier: 'Универсальный', checkTypes: ['visual','functional'] },
  { name: 'Входной контроль затвора DN100', productType: 'Затвор', articleId: 'QC-ZT-100', supplier: 'Универсальный', checkTypes: ['geometry','visual','hydro'] },
  { name: 'Входной контроль затвора DN200', productType: 'Затвор', articleId: 'QC-ZT-200', supplier: 'Универсальный', checkTypes: ['geometry','visual'] },
  { name: 'Проверка герметичности корпуса', productType: 'Арматура', articleId: 'QC-GK-01', supplier: 'Универсальный', checkTypes: ['hydro'] },
  { name: 'Проверка герметичности затвора', productType: 'Арматура', articleId: 'QC-GZ-01', supplier: 'Универсальный', checkTypes: ['hydro'] },
  { name: 'Функц. тест электропривода АУМА', productType: 'Электропривод', articleId: 'QC-FT-AUMA', supplier: 'Универсальный', checkTypes: ['functional'] },
  { name: 'Функц. тест электропривода Rotork', productType: 'Электропривод', articleId: 'QC-FT-ROT', supplier: 'Универсальный', checkTypes: ['functional'] },
  { name: 'Контроль массогабаритных DN50-100', productType: 'Арматура', articleId: 'QC-MG-50', supplier: 'Универсальный', checkTypes: ['geometry'] },
  { name: 'Контроль массогабаритных DN150-300', productType: 'Арматура', articleId: 'QC-MG-150', supplier: 'Универсальный', checkTypes: ['geometry'] },
  { name: 'Визуальный контроль покрытия', productType: 'Арматура', articleId: 'QC-VK-01', supplier: 'Универсальный', checkTypes: ['visual'] },
  { name: 'Визуальный контроль маркировки', productType: 'Арматура', articleId: 'QC-VM-01', supplier: 'Универсальный', checkTypes: ['visual'] },
  { name: 'Комплексная проверка DN150+', productType: 'Арматура', articleId: 'QC-KP-150', supplier: 'Универсальный', checkTypes: ['geometry','hydro','visual','functional'] },
  { name: 'Комплексная проверка DN400+', productType: 'Арматура', articleId: 'QC-KP-400', supplier: 'Универсальный', checkTypes: ['geometry','hydro','visual','functional'] },
  { name: 'Проверка документации', productType: 'Арматура', articleId: 'QC-DOC-01', supplier: 'Универсальный', checkTypes: ['visual'] },
  { name: 'Проверка упаковки', productType: 'Арматура', articleId: 'QC-UPK-01', supplier: 'Универсальный', checkTypes: ['visual'] },
  { name: 'Проверка фланцевых соединений', productType: 'Фланец', articleId: 'QC-FL-01', supplier: 'Универсальный', checkTypes: ['geometry','visual'] },
  { name: 'Проверка сварных швов', productType: 'Арматура', articleId: 'QC-SV-01', supplier: 'Универсальный', checkTypes: ['visual'] },
];

// --- 20 дополнительных ---
const extraTemplateData = [
  { name: 'Расшир. проверка задвижки стальной', productType: 'Задвижка', articleId: 'EXT-ZK-ST', supplier: 'ПАО ЧЗЭМ', checkTypes: ['geometry','hydro','visual','functional'] },
  { name: 'Расшир. проверка крана полнопроходн.', productType: 'Кран шаровой', articleId: 'EXT-KS-PP', supplier: 'ООО Армалит', checkTypes: ['geometry','hydro','functional'] },
  { name: 'Расшир. проверка затвора чугунного', productType: 'Затвор', articleId: 'EXT-ZT-CH', supplier: 'ООО Данфосс', checkTypes: ['geometry','visual','functional'] },
  { name: 'Расшир. проверка клапана запорного', productType: 'Клапан', articleId: 'EXT-KZ-01', supplier: 'АО БАЗ', checkTypes: ['geometry','hydro','visual'] },
  { name: 'Расшир. проверка клапана регулир.', productType: 'Клапан', articleId: 'EXT-KR-01', supplier: 'Emerson Fisher', checkTypes: ['geometry','hydro','functional'] },
  { name: 'Испытание корпуса PN40', productType: 'Арматура', articleId: 'EXT-IK-40', supplier: 'Универсальный', checkTypes: ['hydro','visual'] },
  { name: 'Испытание корпуса PN63', productType: 'Арматура', articleId: 'EXT-IK-63', supplier: 'Универсальный', checkTypes: ['hydro','visual'] },
  { name: 'Испытание привода на цикличность', productType: 'Электропривод', articleId: 'EXT-CYC-01', supplier: 'AUMA GmbH', checkTypes: ['functional'] },
  { name: 'Контроль покрытия эмалью', productType: 'Арматура', articleId: 'EXT-EM-01', supplier: 'Универсальный', checkTypes: ['visual'] },
  { name: 'Контроль покрытия эпоксидным', productType: 'Арматура', articleId: 'EXT-EP-01', supplier: 'Универсальный', checkTypes: ['visual'] },
  { name: 'ППИ расширенная (Китай) задвижки', productType: 'Задвижка', articleId: 'EXT-PPI-ZK', supplier: 'Shanghai Valve Co.', checkTypes: ['ppi','visual','geometry','hydro'] },
  { name: 'ППИ расширенная (Китай) краны', productType: 'Кран шаровой', articleId: 'EXT-PPI-KS', supplier: 'Wenzhou Weike', checkTypes: ['ppi','visual','geometry','functional'] },
  { name: 'Контроль приёмки DN25 компл.', productType: 'Арматура', articleId: 'EXT-KP-25', supplier: 'Универсальный', checkTypes: ['geometry','hydro','visual'] },
  { name: 'Контроль приёмки DN50 компл.', productType: 'Арматура', articleId: 'EXT-KP-50', supplier: 'Универсальный', checkTypes: ['geometry','hydro','visual'] },
  { name: 'Контроль приёмки DN100 компл.', productType: 'Арматура', articleId: 'EXT-KP-100', supplier: 'Универсальный', checkTypes: ['geometry','hydro','visual','functional'] },
  { name: 'Проверка коррозионной стойкости', productType: 'Арматура', articleId: 'EXT-COR-01', supplier: 'Универсальный', checkTypes: ['visual'] },
  { name: 'Проверка сварных соединений NDT', productType: 'Арматура', articleId: 'EXT-NDT-01', supplier: 'Универсальный', checkTypes: ['visual'] },
  { name: 'Механические испытания образцов', productType: 'Арматура', articleId: 'EXT-MECH-01', supplier: 'Универсальный', checkTypes: ['geometry','functional'] },
  { name: 'Проверка фланцевых уплотнений', productType: 'Фланец', articleId: 'EXT-FU-01', supplier: 'ООО Метизы', checkTypes: ['geometry','visual','hydro'] },
  { name: 'Контроль геометрии после ремонта', productType: 'Арматура', articleId: 'EXT-REP-01', supplier: 'Универсальный', checkTypes: ['geometry','visual'] },
];

const otkTemplates = otkTemplateData.map(d => createTemplate(d, 'otk', 'usr_seed_admin1'));
const vedTemplates = vedTemplateData.map(d => createTemplate(d, 'ved', 'usr_seed_ved1'));
const inspTemplates = inspTemplateData.map(d => createTemplate(d, 'otk', 'usr_seed_insp1'));
const extraTemplates = extraTemplateData.map((d, i) => createTemplate(d, i < 10 ? 'otk' : 'ved', i < 10 ? 'usr_seed_admin2' : 'usr_seed_ved2'));

const allTemplates = [...otkTemplates, ...vedTemplates, ...inspTemplates, ...extraTemplates];
console.log(`  ✅ ${allTemplates.length} шаблонов (30 ОТК + 30 ВЭД + 20 быстрых + 20 расшир.)`);

// ====================================================
// 3. ПАРТИИ (30 шт.)
// ====================================================
console.log('📋 Шаг 3: Создание 30 партий...');

const otkSuppliers = ['ПАО ЧЗЭМ', 'ООО Армалит', 'ООО Данфосс', 'АО БАЗ', 'ЗАО Компенсатор', 'AUMA GmbH', 'Emerson Fisher', 'ООО Метизы'];
const vedSuppliers = ['Shanghai Valve Co.', 'Vana Sanayi A.S.', 'Socla SpA', 'Jindal Pipes Ltd', 'Baosteel Group', 'KSB SE', 'Korea Flange Co.', 'Macoga Turkey'];

function createOrder(dept, creatorId, templates, orderIdx) {
  const createdAt = randomDateWithin(60);
  const sups = dept === 'otk' ? otkSuppliers : vedSuppliers;
  const priorities = ['normal', 'normal', 'normal', 'high', 'high', 'urgent'];
  const priority = pick(priorities);

  const itemCount = randInt(2, 5);
  const items = [];
  for (let j = 0; j < itemCount; j++) {
    const tpl = pick(templates);
    const unitCount = randInt(2, 6);
    const units = [];
    for (let k = 0; k < unitCount; k++) {
      units.push({
        id: generateId('unit'),
        serialNumber: `SN-${dept.toUpperCase()}-${orderIdx + 1}-${j + 1}-${k + 1}`,
        status: 'pending'
      });
    }
    items.push({
      id: generateId('item'),
      templateId: tpl.id,
      templateName: tpl.name,
      productType: tpl.productType,
      articleId: tpl.articleId,
      quantity: unitCount,
      priority,
      units
    });
  }

  const prefix = dept === 'otk' ? 'ОТК' : 'ВЭД';
  return {
    id: generateId('ord'),
    department: dept,
    supplier: pick(sups),
    contractNumber: `${prefix}-2026-${String(orderIdx + 1).padStart(3, '0')}`,
    status: 'pending',
    priority,
    items,
    comments: [],
    createdBy: creatorId,
    createdByName: users.find(u => u.id === creatorId)?.fullName || '',
    createdAt,
    deadline: deadlineFrom(createdAt, -5, 35), // some past deadlines (overdue)
    assignedInspectorId: null,
    assignedInspectorIds: [],
    sectionAssignments: {},
    _updatedAt: now
  };
}

const inspectorIds = ['usr_seed_insp1', 'usr_seed_insp2', 'usr_seed_insp3'];
const allOrders = [];

// 12 ОТК партий
for (let i = 0; i < 12; i++) {
  const creator = i < 6 ? 'usr_seed_admin1' : (i < 9 ? 'usr_seed_admin2' : 'usr_seed_admin3');
  const order = createOrder('otk', creator, otkTemplates, i);
  order.assignedInspectorIds = [inspectorIds[i % 3]];
  if (i < 3) order.assignedInspectorIds.push(inspectorIds[(i + 1) % 3]); // some have 2 inspectors
  allOrders.push(order);
}
// 12 ВЭД партий
for (let i = 0; i < 12; i++) {
  const creator = i < 6 ? 'usr_seed_ved1' : (i < 9 ? 'usr_seed_ved2' : 'usr_seed_ved3');
  const order = createOrder('ved', creator, vedTemplates, i + 12);
  order.assignedInspectorIds = [inspectorIds[i % 3]];
  allOrders.push(order);
}
// 6 от инспекторов
for (let i = 0; i < 6; i++) {
  const creator = inspectorIds[i % 3];
  const order = createOrder('otk', creator, inspTemplates, i + 24);
  order.assignedInspectorIds = [creator];
  allOrders.push(order);
}

let totalItems = 0, totalUnits = 0;
allOrders.forEach(o => { totalItems += o.items.length; o.items.forEach(it => { totalUnits += it.units.length; }); });
console.log(`  ✅ ${allOrders.length} партий (${totalItems} позиций, ${totalUnits} единиц)`);

// ====================================================
// 4. ПРОВЕРКИ (~200 шт.)
// ====================================================
console.log('📋 Шаг 4: Создание ~200 проверок...');

function generateMeasurement(param, shouldPass) {
  let actualValue;
  if (param.inputType === 'number') {
    const nom = parseFloat(param.nominal) || 100;
    const tp = parseFloat(param.tolerancePlus) || 1;
    const tm = parseFloat(param.toleranceMinus) || 1;
    if (shouldPass) {
      actualValue = nom - tm + Math.random() * (tp + tm);
    } else {
      actualValue = Math.random() > 0.5 ? nom + tp + 1 + Math.random() * 5 : nom - tm - 1 - Math.random() * 5;
    }
    actualValue = Math.round(actualValue * 100) / 100;
  } else if (param.inputType === 'boolean') {
    actualValue = shouldPass ? (param.nominal ?? true) : !(param.nominal ?? true);
  } else if (param.inputType === 'select') {
    const acc = param.acceptableValues || [];
    const all = param.options || [];
    if (shouldPass && acc.length > 0) actualValue = pick(acc);
    else { const bad = all.filter(o => !acc.includes(o)); actualValue = bad.length > 0 ? bad[0] : all[all.length - 1]; }
  } else {
    actualValue = shouldPass ? 'Без замечаний' : 'Обнаружены дефекты';
  }

  let result = 'info', deviation = null;
  if (param.inputType === 'number') {
    const nom = parseFloat(param.nominal) || 0;
    deviation = Math.round((actualValue - nom) * 1000) / 1000;
    result = (actualValue >= nom - (param.toleranceMinus || 0) && actualValue <= nom + (param.tolerancePlus || 0)) ? 'pass' : 'fail';
  } else if (param.inputType === 'boolean') {
    result = (actualValue === (param.nominal ?? true)) ? 'pass' : 'fail';
  } else if (param.inputType === 'select') {
    result = (param.acceptableValues || []).includes(actualValue) ? 'pass' : 'fail';
  }

  return { parameterId: param.id, parameterName: param.name, unit: param.unit || '', inputType: param.inputType,
    nominal: param.nominal, tolerancePlus: param.tolerancePlus, toleranceMinus: param.toleranceMinus,
    acceptableValues: param.acceptableValues, actualValue, result, deviation };
}

function createInspection(template, inspector, orderId, unitSN, dept, passRate) {
  const shouldPass = Math.random() < passRate;
  const startedAt = randomDateWithin(30);
  const completedAt = new Date(new Date(startedAt).getTime() + randInt(600, 7200) * 1000).toISOString();

  const sections = template.sections.map(sec => {
    const secPass = shouldPass || Math.random() > 0.3;
    const measurements = sec.parameters.map(p => generateMeasurement(p, secPass && (shouldPass || Math.random() > 0.5)));
    const evaluable = measurements.filter(m => m.result !== 'info');
    const sectionResult = evaluable.length === 0 ? 'pass' : evaluable.every(m => m.result === 'pass') ? 'pass' : 'fail';
    return { sectionId: sec.id, sectionName: sec.name, checkType: sec.checkType, measurements, sectionResult };
  });

  return {
    id: generateId('insp'),
    templateId: template.id,
    templateName: template.name,
    templateVersion: 1,
    department: dept,
    inspectorId: inspector.id,
    inspectorName: inspector.fullName,
    orderId: orderId || null,
    status: 'completed',
    superseded: false,
    previousInspectionId: null,
    productInfo: {
      productType: template.productType,
      serialNumber: unitSN || `SN-${Math.random().toString(36).substring(2,8).toUpperCase()}`,
      articleId: template.articleId,
      supplier: template.supplier
    },
    sections,
    overallResult: sections.every(s => s.sectionResult === 'pass') ? 'pass' : 'fail',
    startedAt,
    completedAt,
    notes: '',
    _updatedAt: now
  };
}

const passRates = {
  'usr_seed_admin1': 0.75, 'usr_seed_admin2': 0.80, 'usr_seed_admin3': 0.70,
  'usr_seed_insp1': 0.90, 'usr_seed_insp2': 0.70, 'usr_seed_insp3': 0.60,
  'usr_seed_ved1': 0.65, 'usr_seed_ved2': 0.70, 'usr_seed_ved3': 0.60,
};

const allInspections = [];

// Admin inspections (3 admins × 8 = 24)
for (const adm of users.filter(u => u.role === 'admin')) {
  for (let i = 0; i < 8; i++) {
    const tpl = pick(otkTemplates);
    const ord = pick(allOrders.filter(o => o.department === 'otk'));
    allInspections.push(createInspection(tpl, adm, ord.id, `ADM-${adm.username.split('_')[1]}-${i + 1}`, 'otk', passRates[adm.id]));
  }
}

// Inspector inspections (3 × 15 = 45)
for (const insp of users.filter(u => u.role === 'inspector')) {
  for (let i = 0; i < 15; i++) {
    const useOtk = i < 8;
    const tpl = useOtk ? pick(otkTemplates) : pick(inspTemplates);
    const ord = useOtk ? pick(allOrders.filter(o => o.department === 'otk')) : pick(allOrders.slice(24));
    allInspections.push(createInspection(tpl, insp, ord.id, `INSP-${insp.username.split('_')[1]}-${i + 1}`, 'otk', passRates[insp.id]));
  }
}

// VED inspections (3 × 12 = 36)
for (const ved of users.filter(u => u.role === 'ved')) {
  for (let i = 0; i < 12; i++) {
    const tpl = pick(vedTemplates);
    const ord = pick(allOrders.filter(o => o.department === 'ved'));
    allInspections.push(createInspection(tpl, ved, ord.id, `VED-${ved.username.split('_')[1]}-${i + 1}`, 'ved', passRates[ved.id]));
  }
}

// Extra inspections with reinspections (superseded pairs)
const reinspections = [];
const failedInsps = allInspections.filter(i => i.overallResult === 'fail').slice(0, 15);
for (const orig of failedInsps) {
  orig.superseded = true;
  const reinsp = createInspection(
    allTemplates.find(t => t.id === orig.templateId) || pick(otkTemplates),
    users.find(u => u.id === orig.inspectorId) || users[3],
    orig.orderId,
    orig.productInfo.serialNumber + '-R',
    orig.department,
    0.85 // reinspections pass more often
  );
  reinsp.previousInspectionId = orig.id;
  reinspections.push(reinsp);
}
allInspections.push(...reinspections);

console.log(`  ✅ ${allInspections.length} проверок (24 admin + 45 insp + 36 ved + ${reinspections.length} перепроверок)`);

// ====================================================
// 5. ОБНОВЛЕНИЕ СТАТУСОВ ПАРТИЙ
// ====================================================
console.log('📋 Шаг 5: Обновление статусов...');

let completedUnitCount = 0;
allOrders.forEach(order => {
  order.items.forEach(item => {
    item.units.forEach(unit => {
      if (Math.random() < 0.6) {
        unit.status = 'completed';
        completedUnitCount++;
      }
    });
  });
  const allUnits = order.items.flatMap(it => it.units);
  const done = allUnits.filter(u => u.status === 'completed').length;
  if (done === allUnits.length) order.status = 'completed';
  else if (done > 0) order.status = 'in_progress';
});

console.log(`  ✅ ${completedUnitCount} единиц завершены`);

// ====================================================
// 6. АУДИТ-ЛОГ
// ====================================================
console.log('📋 Шаг 6: Генерация аудит-лога...');

const auditLog = [];

// Order creation events
allOrders.forEach(o => {
  const creator = users.find(u => u.id === o.createdBy);
  auditLog.push({
    id: generateId('aud'),
    userId: o.createdBy,
    userName: creator?.fullName || 'System',
    action: 'order_created',
    entityType: 'order',
    entityId: o.id,
    details: `Создана партия ${o.contractNumber}`,
    timestamp: o.createdAt,
    _updatedAt: now
  });
});

// Inspection completed events
allInspections.filter(i => !i.superseded).slice(0, 50).forEach(i => {
  auditLog.push({
    id: generateId('aud'),
    userId: i.inspectorId,
    userName: i.inspectorName,
    action: 'inspection_completed',
    entityType: 'inspection',
    entityId: i.id,
    details: `Проверка завершена: ${i.templateName} — ${i.overallResult === 'pass' ? 'ГОДЕН' : 'БРАК'}`,
    timestamp: i.completedAt,
    _updatedAt: now
  });
});

// Priority change events
allOrders.filter(o => o.priority !== 'normal').slice(0, 10).forEach(o => {
  auditLog.push({
    id: generateId('aud'),
    userId: 'usr_seed_admin1',
    userName: 'Петров Алексей Сергеевич',
    action: 'priority_changed',
    entityType: 'order',
    entityId: o.id,
    details: `Приоритет партии ${o.contractNumber} изменён на ${o.priority}`,
    timestamp: randomDateWithin(20),
    _updatedAt: now
  });
});

console.log(`  ✅ ${auditLog.length} записей аудита`);

// ====================================================
// 7. ОТПРАВКА НА СЕРВЕР
// ====================================================
console.log('');
console.log('📤 Отправка данных на сервер...');

const payload = {
  otk_users: users,
  otk_templates: allTemplates,
  otk_orders: allOrders,
  otk_inspections: allInspections,
  otk_audit_log: auditLog,
  otk_folders: [],
  otk_template_filters: []
};

const totalRecords = users.length + allTemplates.length + allOrders.length + allInspections.length + auditLog.length;
console.log(`  Всего записей: ${totalRecords}`);

try {
  const res = await fetch(`${API_URL}/api/sync.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const data = await res.json();

  if (data.ok) {
    console.log(`  ✅ Данные отправлены! Версия БД: ${data.version}`);
  } else {
    console.error('  ❌ Ошибка:', JSON.stringify(data));
    process.exit(1);
  }
} catch (e) {
  console.error('  ❌ Ошибка подключения:', e.message);
  process.exit(1);
}

// ====================================================
// ИТОГИ
// ====================================================
const passed = allInspections.filter(i => i.overallResult === 'pass' && !i.superseded).length;
const failed = allInspections.filter(i => i.overallResult === 'fail' && !i.superseded).length;
const active = allInspections.filter(i => !i.superseded).length;
const passRate = active > 0 ? Math.round(passed / active * 100) : 0;

console.log('');
console.log('╔══════════════════════════════════════════╗');
console.log('║            ИТОГИ ГЕНЕРАЦИИ               ║');
console.log('╠══════════════════════════════════════════╣');
console.log(`║ Пользователей:    ${String(users.length).padStart(4)}                   ║`);
console.log(`║ Шаблонов:         ${String(allTemplates.length).padStart(4)}                   ║`);
console.log(`║ Партий:           ${String(allOrders.length).padStart(4)}                   ║`);
console.log(`║ Позиций:          ${String(totalItems).padStart(4)}                   ║`);
console.log(`║ Единиц:           ${String(totalUnits).padStart(4)}                   ║`);
console.log(`║ Проверок:         ${String(allInspections.length).padStart(4)}                   ║`);
console.log(`║ Перепроверок:     ${String(reinspections.length).padStart(4)}                   ║`);
console.log(`║ Годность:         ${String(passRate).padStart(3)}%                   ║`);
console.log(`║ Аудит-лог:        ${String(auditLog.length).padStart(4)}                   ║`);
console.log('╠══════════════════════════════════════════╣');
console.log('║ ЛОГИНЫ (пароль: test123):                ║');
console.log('║   admin_petrov    — Администратор ОТК    ║');
console.log('║   insp_ivanov     — Инспектор            ║');
console.log('║   ved_kuznetsov   — Отдел ВЭД            ║');
console.log('║   sales_fedorov   — Менеджер продаж      ║');
console.log('║   super_director  — Суперпользователь    ║');
console.log('╚══════════════════════════════════════════╝');
