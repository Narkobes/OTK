// ===========================================
// test-seed.js — Масштабный тестовый генератор данных
// Запускать в консоли браузера на странице приложения
// ===========================================

(function runFullTest() {
  'use strict';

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

  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; }
  }

  function save(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
  }

  const KEYS = {
    users: 'otk_users',
    templates: 'otk_templates',
    inspections: 'otk_inspections',
    orders: 'otk_orders',
    folders: 'otk_folders'
  };

  // Генерация случайной даты за последние N дней
  function randomDateWithin(daysBack) {
    const d = new Date();
    d.setDate(d.getDate() - Math.floor(Math.random() * daysBack));
    d.setHours(Math.floor(Math.random() * 10) + 8, Math.floor(Math.random() * 60));
    return d.toISOString();
  }

  // Дедлайн через 3-30 дней от переданной даты
  function deadlineFrom(dateStr, minDays, maxDays) {
    const d = new Date(dateStr);
    d.setDate(d.getDate() + minDays + Math.floor(Math.random() * (maxDays - minDays)));
    return d.toISOString();
  }

  const now = new Date().toISOString();

  console.log('=== НАЧАЛО ГЕНЕРАЦИИ ТЕСТОВЫХ ДАННЫХ ===');

  // ====================================================
  // 1. СОЗДАНИЕ ПОЛЬЗОВАТЕЛЕЙ 3 РОЛЕЙ (admin, inspector, ved)
  // ====================================================
  console.log('\n📋 Шаг 1: Создание пользователей...');

  const testUsers = [
    // ADMIN (отдел ОТК)
    { id: 'usr_test_admin1', username: 'admin_petrov', fullName: 'Петров Алексей Сергеевич', role: 'admin' },
    { id: 'usr_test_admin2', username: 'admin_sidorova', fullName: 'Сидорова Мария Ивановна', role: 'admin' },
    { id: 'usr_test_admin3', username: 'admin_kozlov', fullName: 'Козлов Дмитрий Павлович', role: 'admin' },

    // INSPECTOR (инспекторы)
    { id: 'usr_test_insp1', username: 'insp_ivanov', fullName: 'Иванов Николай Андреевич', role: 'inspector' },
    { id: 'usr_test_insp2', username: 'insp_smirnova', fullName: 'Смирнова Ольга Дмитриевна', role: 'inspector' },
    { id: 'usr_test_insp3', username: 'insp_volkov', fullName: 'Волков Артём Викторович', role: 'inspector' },

    // VED (отдел ВЭД)
    { id: 'usr_test_ved1', username: 'ved_kuznetsov', fullName: 'Кузнецов Виктор Алексеевич', role: 'ved' },
    { id: 'usr_test_ved2', username: 'ved_morozova', fullName: 'Морозова Анна Петровна', role: 'ved' },
    { id: 'usr_test_ved3', username: 'ved_lebedev', fullName: 'Лебедев Сергей Николаевич', role: 'ved' }
  ];

  const existingUsers = load(KEYS.users);
  // Удаляем предыдущие тестовые данные
  const cleanedUsers = existingUsers.filter(u => !u.id?.startsWith('usr_test_'));

  testUsers.forEach(u => {
    u.passwordHash = simpleHash('test123');
    u.active = true;
    u.createdAt = now;
    u._updatedAt = now;
  });

  save(KEYS.users, [...cleanedUsers, ...testUsers]);
  console.log(`  ✅ Создано ${testUsers.length} пользователей (3 admin, 3 inspector, 3 ved)`);
  testUsers.forEach(u => console.log(`     ${u.role.padEnd(10)} | ${u.username.padEnd(18)} | ${u.fullName}`));

  // ====================================================
  // 2. СОЗДАНИЕ ШАБЛОНОВ — 10 на каждую роль (30 всего)
  // ====================================================
  console.log('\n📋 Шаг 2: Создание шаблонов...');

  // Данные для ОТК-шаблонов (admin создаёт, department = 'otk')
  const otkTemplateData = [
    { name: 'Задвижка клиновая DN50', productType: 'Задвижка', articleId: 'ZK-50-25', supplier: 'ПАО ЧЗЭМ', checkTypes: ['geometry','hydro','visual'] },
    { name: 'Задвижка клиновая DN100', productType: 'Задвижка', articleId: 'ZK-100-25', supplier: 'ПАО ЧЗЭМ', checkTypes: ['geometry','hydro','visual'] },
    { name: 'Кран шаровой DN25', productType: 'Кран шаровой', articleId: 'KSh-25-40', supplier: 'ООО Армалит', checkTypes: ['geometry','hydro','functional'] },
    { name: 'Кран шаровой DN80', productType: 'Кран шаровой', articleId: 'KSh-80-16', supplier: 'ООО Армалит', checkTypes: ['geometry','hydro','functional'] },
    { name: 'Затвор дисковый DN150', productType: 'Затвор', articleId: 'ZD-150-10', supplier: 'ООО Данфосс', checkTypes: ['geometry','visual','functional'] },
    { name: 'Клапан обратный DN32', productType: 'Клапан', articleId: 'KO-32-16', supplier: 'АО Благовещенский арм. завод', checkTypes: ['geometry','hydro'] },
    { name: 'Клапан предохранительный DN50', productType: 'Клапан', articleId: 'KP-50-40', supplier: 'АО Благовещенский арм. завод', checkTypes: ['geometry','hydro','functional'] },
    { name: 'Фланец воротниковый DN100', productType: 'Фланец', articleId: 'FV-100-16', supplier: 'ООО Метизы', checkTypes: ['geometry','visual'] },
    { name: 'Компенсатор сильфонный DN80', productType: 'Компенсатор', articleId: 'KS-80-25', supplier: 'ЗАО Компенсатор', checkTypes: ['geometry','hydro','visual'] },
    { name: 'Электропривод АУМА SA07.6', productType: 'Электропривод', articleId: 'EP-SA076', supplier: 'AUMA GmbH', checkTypes: ['visual','functional'] }
  ];

  // Данные для ВЭД-шаблонов (ved создаёт, department = 'ved')
  const vedTemplateData = [
    { name: 'ППИ — Задвижки партия (Китай)', productType: 'Задвижка', articleId: 'PPi-ZK-CN', supplier: 'Shanghai Valve Co.', checkTypes: ['ppi','visual'] },
    { name: 'ППИ — Краны шаровые партия (Турция)', productType: 'Кран шаровой', articleId: 'PPi-KS-TR', supplier: 'Vana Sanayi A.S.', checkTypes: ['ppi','visual'] },
    { name: 'ППИ — Затворы партия (Италия)', productType: 'Затвор', articleId: 'PPi-ZT-IT', supplier: 'Socla SpA', checkTypes: ['ppi','visual','geometry'] },
    { name: 'ППИ — Фитинги (Индия)', productType: 'Фитинги', articleId: 'PPi-FT-IN', supplier: 'Jindal Pipes Ltd', checkTypes: ['ppi','visual'] },
    { name: 'ППИ — Фланцы (Корея)', productType: 'Фланец', articleId: 'PPi-FL-KR', supplier: 'Korea Flange Co.', checkTypes: ['ppi','geometry'] },
    { name: 'ППИ — Трубы бесшовные (Китай)', productType: 'Трубы', articleId: 'PPi-TB-CN', supplier: 'Baosteel Group', checkTypes: ['ppi','geometry','visual'] },
    { name: 'ППИ — Насосы центробежные (Германия)', productType: 'Насос', articleId: 'PPi-NC-DE', supplier: 'KSB SE', checkTypes: ['ppi','visual','functional'] },
    { name: 'ППИ — Электроприводы (Чехия)', productType: 'Электропривод', articleId: 'PPi-EP-CZ', supplier: 'Rotork CZ s.r.o.', checkTypes: ['ppi','visual','functional'] },
    { name: 'ППИ — Компенсаторы резиновые (Турция)', productType: 'Компенсатор', articleId: 'PPi-KR-TR', supplier: 'Macoga Turkey', checkTypes: ['ppi','geometry','visual'] },
    { name: 'ППИ — Прокладки (Южная Корея)', productType: 'Прокладки', articleId: 'PPi-PR-KR', supplier: 'Donit Tesnit Korea', checkTypes: ['ppi','visual'] }
  ];

  // Данные для инспекторских шаблонов (тоже department = 'otk')
  const inspTemplateData = [
    { name: 'Быстрая проверка задвижки', productType: 'Задвижка', articleId: 'QC-ZK-01', supplier: 'Универсальный', checkTypes: ['visual','geometry'] },
    { name: 'Быстрая проверка крана', productType: 'Кран шаровой', articleId: 'QC-KS-01', supplier: 'Универсальный', checkTypes: ['visual','functional'] },
    { name: 'Входной контроль затвора', productType: 'Затвор', articleId: 'QC-ZT-01', supplier: 'Универсальный', checkTypes: ['geometry','visual','hydro'] },
    { name: 'Проверка герметичности корпуса', productType: 'Арматура', articleId: 'QC-GK-01', supplier: 'Универсальный', checkTypes: ['hydro'] },
    { name: 'Проверка герметичности затвора', productType: 'Арматура', articleId: 'QC-GZ-01', supplier: 'Универсальный', checkTypes: ['hydro'] },
    { name: 'Функциональный тест привода', productType: 'Электропривод', articleId: 'QC-FT-01', supplier: 'Универсальный', checkTypes: ['functional'] },
    { name: 'Контроль массогабаритных', productType: 'Арматура', articleId: 'QC-MG-01', supplier: 'Универсальный', checkTypes: ['geometry'] },
    { name: 'Визуальный контроль покрытия', productType: 'Арматура', articleId: 'QC-VK-01', supplier: 'Универсальный', checkTypes: ['visual'] },
    { name: 'Комплексная проверка DN150+', productType: 'Арматура', articleId: 'QC-KP-01', supplier: 'Универсальный', checkTypes: ['geometry','hydro','visual','functional'] },
    { name: 'Проверка документации и маркировки', productType: 'Арматура', articleId: 'QC-DM-01', supplier: 'Универсальный', checkTypes: ['visual'] }
  ];

  // Справочник параметров для каждого типа проверки
  const checkTypeParams = {
    geometry: [
      { name: 'DN (номинальный диаметр)', unit: 'мм', inputType: 'number', nominal: 100, tolerancePlus: 2, toleranceMinus: 2 },
      { name: 'PN (номинальное давление)', unit: 'МПа', inputType: 'number', nominal: 1.6, tolerancePlus: 0.1, toleranceMinus: 0.1 },
      { name: 'Строительная длина', unit: 'мм', inputType: 'number', nominal: 230, tolerancePlus: 3, toleranceMinus: 3 },
      { name: 'Масса', unit: 'кг', inputType: 'number', nominal: 15.5, tolerancePlus: 1, toleranceMinus: 1 }
    ],
    hydro: [
      { name: 'Давление испытания корпуса', unit: 'МПа', inputType: 'number', nominal: 2.4, tolerancePlus: 0.2, toleranceMinus: 0 },
      { name: 'Давление испытания затвора', unit: 'МПа', inputType: 'number', nominal: 1.76, tolerancePlus: 0.2, toleranceMinus: 0 },
      { name: 'Время выдержки', unit: 'сек', inputType: 'number', nominal: 60, tolerancePlus: 10, toleranceMinus: 0 },
      { name: 'Течь через корпус', unit: '', inputType: 'boolean', nominal: false },
      { name: 'Течь через затвор', unit: '', inputType: 'boolean', nominal: false }
    ],
    visual: [
      { name: 'Качество покрытия', unit: '', inputType: 'select', options: ['Отлично', 'Хорошо', 'Удовлетворительно', 'Неудовлетворительно'], acceptableValues: ['Отлично', 'Хорошо', 'Удовлетворительно'] },
      { name: 'Наличие маркировки', unit: '', inputType: 'boolean', nominal: true },
      { name: 'Комплектность', unit: '', inputType: 'boolean', nominal: true },
      { name: 'Дефекты поверхности', unit: '', inputType: 'text' }
    ],
    functional: [
      { name: 'Крутящий момент', unit: 'Н·м', inputType: 'number', nominal: 45, tolerancePlus: 5, toleranceMinus: 5 },
      { name: 'Полный ход', unit: 'мм', inputType: 'number', nominal: 90, tolerancePlus: 2, toleranceMinus: 2 },
      { name: 'Время открытия', unit: 'сек', inputType: 'number', nominal: 15, tolerancePlus: 5, toleranceMinus: 0 },
      { name: 'Работа привода', unit: '', inputType: 'boolean', nominal: true }
    ],
    ppi: [
      { name: 'Визуальный осмотр упаковки', unit: '', inputType: 'select', options: ['Без повреждений', 'Незначительные дефекты', 'Повреждена'], acceptableValues: ['Без повреждений', 'Незначительные дефекты'] },
      { name: 'Целостность упаковки', unit: '', inputType: 'boolean', nominal: true },
      { name: 'Соответствие маркировки', unit: '', inputType: 'boolean', nominal: true },
      { name: 'Наличие документации', unit: '', inputType: 'boolean', nominal: true },
      { name: 'Проверка количества', unit: 'шт', inputType: 'number', nominal: 10, tolerancePlus: 0, toleranceMinus: 0 },
      { name: 'Масса брутто', unit: 'кг', inputType: 'number', nominal: 250, tolerancePlus: 15, toleranceMinus: 15 }
    ]
  };

  function buildSections(checkTypes) {
    return checkTypes.map(ct => {
      const params = (checkTypeParams[ct] || []).map(p => ({
        id: generateId('par'),
        ...p
      }));
      const names = { geometry: 'Геометрия', hydro: 'Гидроиспытания', visual: 'Визуальный контроль', functional: 'Функциональные испытания', ppi: 'Предпогрузочная инспекция (ППИ)' };
      return {
        id: generateId('sec'),
        name: names[ct] || ct,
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
      department: department,
      sections: buildSections(data.checkTypes),
      active: true,
      version: 1,
      folderId: null,
      createdBy: creatorId,
      createdAt: randomDateWithin(60),
      updatedAt: now,
      _updatedAt: now
    };
  }

  // Удаляем предыдущие тестовые шаблоны
  const existingTemplates = load(KEYS.templates).filter(t => !t.id?.startsWith('tpl_'));

  // Создаём шаблоны
  const otkTemplates = otkTemplateData.map(d => createTemplate(d, 'otk', 'usr_test_admin1'));
  const vedTemplates = vedTemplateData.map(d => createTemplate(d, 'ved', 'usr_test_ved1'));
  const inspTemplates = inspTemplateData.map(d => createTemplate(d, 'otk', 'usr_test_insp1'));
  const allNewTemplates = [...otkTemplates, ...vedTemplates, ...inspTemplates];

  // Помечаем тестовые шаблоны
  allNewTemplates.forEach(t => t._testData = true);

  save(KEYS.templates, [...existingTemplates, ...allNewTemplates]);
  console.log(`  ✅ Создано ${allNewTemplates.length} шаблонов:`);
  console.log(`     ОТК (admin):     ${otkTemplates.length} шаблонов`);
  console.log(`     ОТК (inspector): ${inspTemplates.length} шаблонов`);
  console.log(`     ВЭД (ved):       ${vedTemplates.length} шаблонов`);

  // ====================================================
  // 3. СОЗДАНИЕ ПАРТИЙ (ORDERS) — по 3 партии от каждой роли
  // ====================================================
  console.log('\n📋 Шаг 3: Создание партий и отправка на проверку...');

  const suppliers = {
    otk: ['ПАО ЧЗЭМ', 'ООО Армалит', 'ООО Данфосс', 'АО Благовещенский арм. завод', 'ЗАО Компенсатор'],
    ved: ['Shanghai Valve Co.', 'Vana Sanayi A.S.', 'Socla SpA', 'Jindal Pipes Ltd', 'Baosteel Group']
  };

  const contractPrefixes = { otk: 'ОТК', ved: 'ВЭД' };

  function createOrder(dept, creatorId, templates, orderIndex) {
    const createdAt = randomDateWithin(45);
    const supplierList = suppliers[dept];
    const supplier = supplierList[orderIndex % supplierList.length];
    const priorities = ['normal', 'normal', 'normal', 'high', 'urgent'];
    const priority = priorities[Math.floor(Math.random() * priorities.length)];

    // Каждая партия содержит 2-4 позиции (items), каждая позиция ссылается на шаблон
    const itemCount = 2 + Math.floor(Math.random() * 3);
    const items = [];
    for (let j = 0; j < itemCount; j++) {
      const tpl = templates[Math.floor(Math.random() * templates.length)];
      const unitCount = 1 + Math.floor(Math.random() * 4);
      const units = [];
      for (let k = 0; k < unitCount; k++) {
        units.push({
          id: generateId('unit'),
          serialNumber: `SN-${dept.toUpperCase()}-${orderIndex + 1}-${j + 1}-${k + 1}`,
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
        priority: priority,
        units: units
      });
    }

    return {
      id: generateId('ord'),
      department: dept,
      supplier: supplier,
      contractNumber: `${contractPrefixes[dept]}-${2026}-${String(orderIndex + 1).padStart(3, '0')}`,
      status: 'pending',
      priority: priority,
      items: items,
      createdBy: creatorId,
      createdAt: createdAt,
      deadline: deadlineFrom(createdAt, 5, 30),
      assignedInspectorId: null,
      _updatedAt: now
    };
  }

  const existingOrders = load(KEYS.orders).filter(o => !o.id?.startsWith('ord_'));

  // Admin создаёт 4 партии ОТК
  const adminOrders = [];
  for (let i = 0; i < 4; i++) {
    adminOrders.push(createOrder('otk', 'usr_test_admin1', otkTemplates, i));
  }
  // Назначаем инспекторов
  adminOrders[0].assignedInspectorId = 'usr_test_insp1';
  adminOrders[1].assignedInspectorId = 'usr_test_insp2';
  adminOrders[2].assignedInspectorId = 'usr_test_insp3';
  adminOrders[3].assignedInspectorId = 'usr_test_insp1';

  // VED создаёт 4 партии
  const vedOrders = [];
  for (let i = 0; i < 4; i++) {
    vedOrders.push(createOrder('ved', 'usr_test_ved1', vedTemplates, i));
  }

  // Инспектор создаёт 2 партии
  const inspOrders = [];
  for (let i = 0; i < 2; i++) {
    inspOrders.push(createOrder('otk', 'usr_test_insp1', inspTemplates, i + 10));
  }
  inspOrders[0].assignedInspectorId = 'usr_test_insp1';
  inspOrders[1].assignedInspectorId = 'usr_test_insp2';

  const allNewOrders = [...adminOrders, ...vedOrders, ...inspOrders];
  allNewOrders.forEach(o => o._testData = true);

  save(KEYS.orders, [...existingOrders, ...allNewOrders]);
  console.log(`  ✅ Создано ${allNewOrders.length} партий:`);
  console.log(`     ОТК (admin):     ${adminOrders.length} партий`);
  console.log(`     ВЭД (ved):       ${vedOrders.length} партий`);
  console.log(`     ОТК (inspector): ${inspOrders.length} партий`);

  let totalItems = 0, totalUnits = 0;
  allNewOrders.forEach(o => {
    totalItems += o.items.length;
    o.items.forEach(it => { totalUnits += it.units.length; });
  });
  console.log(`     Всего позиций: ${totalItems}, единиц: ${totalUnits}`);

  // ====================================================
  // 4. ФИКТИВНЫЕ ПРОВЕРКИ (INSPECTIONS)
  // ====================================================
  console.log('\n📋 Шаг 4: Проведение фиктивных проверок...');

  function generateMeasurement(param, shouldPass) {
    let actualValue;
    if (param.inputType === 'number') {
      const nom = parseFloat(param.nominal) || 100;
      const tolPlus = parseFloat(param.tolerancePlus) || 1;
      const tolMinus = parseFloat(param.toleranceMinus) || 1;
      if (shouldPass) {
        // Значение в пределах допуска
        const range = tolPlus + tolMinus;
        actualValue = nom - tolMinus + Math.random() * range;
        actualValue = Math.round(actualValue * 100) / 100;
      } else {
        // Значение за пределами допуска
        if (Math.random() > 0.5) {
          actualValue = nom + tolPlus + 1 + Math.random() * 5;
        } else {
          actualValue = nom - tolMinus - 1 - Math.random() * 5;
        }
        actualValue = Math.round(actualValue * 100) / 100;
      }
    } else if (param.inputType === 'boolean') {
      actualValue = shouldPass ? param.nominal : !param.nominal;
    } else if (param.inputType === 'select') {
      const acceptable = param.acceptableValues || [];
      const allOpts = param.options || [];
      if (shouldPass && acceptable.length > 0) {
        actualValue = acceptable[Math.floor(Math.random() * acceptable.length)];
      } else if (!shouldPass) {
        const badOpts = allOpts.filter(o => !acceptable.includes(o));
        actualValue = badOpts.length > 0 ? badOpts[0] : allOpts[allOpts.length - 1];
      } else {
        actualValue = allOpts[0] || 'OK';
      }
    } else if (param.inputType === 'text') {
      actualValue = shouldPass ? 'Без замечаний' : 'Обнаружены царапины, сколы';
    }

    // Вычисляем результат
    let result = 'info';
    let deviation = null;
    if (param.inputType === 'number') {
      const nom = parseFloat(param.nominal) || 0;
      const actual = parseFloat(actualValue);
      const tolPlus = parseFloat(param.tolerancePlus) || 0;
      const tolMinus = parseFloat(param.toleranceMinus) || 0;
      deviation = Math.round((actual - nom) * 1000) / 1000;
      result = (actual >= nom - tolMinus && actual <= nom + tolPlus) ? 'pass' : 'fail';
    } else if (param.inputType === 'boolean') {
      result = (actualValue === param.nominal) ? 'pass' : 'fail';
    } else if (param.inputType === 'select') {
      const acceptable = param.acceptableValues || [];
      result = acceptable.length > 0 ? (acceptable.includes(actualValue) ? 'pass' : 'fail') : 'info';
    }

    return {
      parameterId: param.id,
      parameterName: param.name,
      actualValue: actualValue,
      result: result,
      deviation: deviation
    };
  }

  function createInspection(template, inspectorUser, orderId, unitSN, department, passRate) {
    const shouldPass = Math.random() < passRate;
    const startedAt = randomDateWithin(30);
    const completedAt = new Date(new Date(startedAt).getTime() + Math.random() * 3600000).toISOString();

    const sections = template.sections.map(sec => {
      const sectionShouldPass = shouldPass || Math.random() > 0.3; // Если общий fail, то секции могут быть pass/fail
      const measurements = sec.parameters.map(param => {
        const paramShouldPass = sectionShouldPass && (shouldPass || Math.random() > 0.5);
        return generateMeasurement(param, paramShouldPass);
      });

      const evaluable = measurements.filter(m => m.result !== 'info');
      const sectionResult = evaluable.length === 0 ? 'pass' : evaluable.every(m => m.result === 'pass') ? 'pass' : 'fail';

      return {
        sectionId: sec.id,
        sectionName: sec.name,
        checkType: sec.checkType,
        measurements: measurements,
        sectionResult: sectionResult
      };
    });

    const overallResult = sections.every(s => s.sectionResult === 'pass') ? 'pass' : 'fail';

    return {
      id: generateId('insp'),
      templateId: template.id,
      templateName: template.name,
      department: department,
      inspectorId: inspectorUser.id,
      inspectorName: inspectorUser.fullName,
      orderId: orderId || null,
      status: 'completed',
      productInfo: {
        productType: template.productType,
        serialNumber: unitSN || `SN-${Math.random().toString(36).substring(2,8).toUpperCase()}`,
        articleId: template.articleId,
        supplier: template.supplier
      },
      sections: sections,
      overallResult: overallResult,
      startedAt: startedAt,
      completedAt: completedAt,
      _updatedAt: now,
      _testData: true
    };
  }

  const existingInspections = load(KEYS.inspections).filter(i => !i.id?.startsWith('insp_'));
  const allNewInspections = [];

  // --- 4a. Проверки от ADMIN (роль admin тоже может проводить проверки) ---
  console.log('  🔍 Проверки от Admin (admin_petrov, admin_sidorova)...');
  const adminInspectors = [testUsers[0], testUsers[1]]; // admin_petrov, admin_sidorova

  // Admin проверяет по ОТК-шаблонам (passRate 75%)
  for (const adminUser of adminInspectors) {
    for (let i = 0; i < 5; i++) {
      const tpl = otkTemplates[i % otkTemplates.length];
      const order = adminOrders[i % adminOrders.length];
      const unitSN = `ADM-${adminUser.username.split('_')[1]}-${i + 1}`;
      allNewInspections.push(createInspection(tpl, adminUser, order.id, unitSN, 'otk', 0.75));
    }
  }
  console.log(`     ✅ ${adminInspectors.length * 5} проверок от admin`);

  // --- 4b. Проверки от INSPECTOR (3 инспектора, каждый по 10 проверок) ---
  console.log('  🔍 Проверки от Inspector (insp_ivanov, insp_smirnova, insp_volkov)...');
  const inspectorUsers = [testUsers[3], testUsers[4], testUsers[5]];

  for (const inspUser of inspectorUsers) {
    for (let i = 0; i < 10; i++) {
      // Чередуем ОТК и инспекторские шаблоны
      const useOtk = i < 5;
      const tpl = useOtk ? otkTemplates[i % otkTemplates.length] : inspTemplates[(i - 5) % inspTemplates.length];
      const order = i < 4 ? adminOrders[i % adminOrders.length] : inspOrders[i % inspOrders.length];
      const unitSN = `INSP-${inspUser.username.split('_')[1]}-${i + 1}`;
      // Иванов хороший (90%), Смирнова средняя (70%), Волков строгий (60%)
      const passRates = { 'insp_ivanov': 0.9, 'insp_smirnova': 0.7, 'insp_volkov': 0.6 };
      const passRate = passRates[inspUser.username] || 0.75;
      allNewInspections.push(createInspection(tpl, inspUser, order.id, unitSN, 'otk', passRate));
    }
  }
  console.log(`     ✅ ${inspectorUsers.length * 10} проверок от inspector`);

  // --- 4c. Проверки от VED (3 пользователя ВЭД, каждый по 8 проверок) ---
  console.log('  🔍 Проверки от VED (ved_kuznetsov, ved_morozova, ved_lebedev)...');
  const vedUsers = [testUsers[6], testUsers[7], testUsers[8]];

  for (const vedUser of vedUsers) {
    for (let i = 0; i < 8; i++) {
      const tpl = vedTemplates[i % vedTemplates.length];
      const order = vedOrders[i % vedOrders.length];
      const unitSN = `VED-${vedUser.username.split('_')[1]}-${i + 1}`;
      // ВЭД обычно строже: 65% pass
      allNewInspections.push(createInspection(tpl, vedUser, order.id, unitSN, 'ved', 0.65));
    }
  }
  console.log(`     ✅ ${vedUsers.length * 8} проверок от ved`);

  save(KEYS.inspections, [...existingInspections, ...allNewInspections]);

  // ====================================================
  // 4d. ОБНОВЛЯЕМ СТАТУСЫ ПАРТИЙ И ЕДИНИЦ
  // ====================================================
  console.log('\n📋 Шаг 4d: Обновление статусов партий...');

  const updatedOrders = load(KEYS.orders);
  // Помечаем часть единиц как completed
  let completedUnits = 0;
  updatedOrders.forEach(order => {
    if (!order._testData) return;
    order.items.forEach(item => {
      item.units.forEach((unit, idx) => {
        // Завершаем ~60% единиц
        if (Math.random() < 0.6) {
          unit.status = 'completed';
          completedUnits++;
        }
      });
    });
    // Обновляем статус партии
    const allUnits = order.items.flatMap(it => it.units);
    const doneCount = allUnits.filter(u => u.status === 'completed').length;
    if (doneCount === allUnits.length) {
      order.status = 'completed';
    } else if (doneCount > 0) {
      order.status = 'in_progress';
    }
  });

  save(KEYS.orders, updatedOrders);
  console.log(`  ✅ Обновлены статусы: ${completedUnits} единиц завершены`);

  // ====================================================
  // 5. ПРОВЕРКА СТАТИСТИКИ
  // ====================================================
  console.log('\n📊 Шаг 5: Проверка статистики...');

  const finalInspections = load(KEYS.inspections).filter(i => !i._deleted);
  const finalTemplates = load(KEYS.templates).filter(t => !t._deleted);
  const finalOrders = load(KEYS.orders).filter(o => !o._deleted);
  const finalUsers = load(KEYS.users).filter(u => !u._deleted);

  // Общая статистика
  const totalInsp = finalInspections.filter(i => i.status === 'completed');
  const totalPassed = totalInsp.filter(i => i.overallResult === 'pass');
  const totalFailed = totalInsp.filter(i => i.overallResult === 'fail');
  const overallPassRate = totalInsp.length > 0 ? Math.round((totalPassed.length / totalInsp.length) * 100) : 0;

  console.log('\n  ╔══════════════════════════════════════════════════╗');
  console.log('  ║           ИТОГОВАЯ СТАТИСТИКА ТЕСТА              ║');
  console.log('  ╠══════════════════════════════════════════════════╣');
  console.log(`  ║ Пользователей:  ${String(finalUsers.length).padStart(5)}                           ║`);
  console.log(`  ║ Шаблонов:       ${String(finalTemplates.length).padStart(5)}                           ║`);
  console.log(`  ║ Партий:         ${String(finalOrders.length).padStart(5)}                           ║`);
  console.log(`  ║ Проверок:       ${String(totalInsp.length).padStart(5)}                           ║`);
  console.log(`  ║ Годных:         ${String(totalPassed.length).padStart(5)} (${String(overallPassRate).padStart(3)}%)                    ║`);
  console.log(`  ║ Брак:           ${String(totalFailed.length).padStart(5)} (${String(100 - overallPassRate).padStart(3)}%)                    ║`);
  console.log('  ╠══════════════════════════════════════════════════╣');

  // Статистика по отделам
  const depts = ['otk', 'ved'];
  depts.forEach(dept => {
    const deptInsp = totalInsp.filter(i => (i.department || 'otk') === dept);
    const deptPassed = deptInsp.filter(i => i.overallResult === 'pass');
    const deptRate = deptInsp.length > 0 ? Math.round((deptPassed.length / deptInsp.length) * 100) : 0;
    const deptTpl = finalTemplates.filter(t => (t.department || 'otk') === dept);
    const deptOrd = finalOrders.filter(o => (o.department || 'otk') === dept);
    const label = dept === 'otk' ? 'ОТК' : 'ВЭД';
    console.log(`  ║ ${label}:                                            ║`);
    console.log(`  ║   Шаблонов: ${String(deptTpl.length).padStart(3)} | Партий: ${String(deptOrd.length).padStart(3)} | Проверок: ${String(deptInsp.length).padStart(3)}   ║`);
    console.log(`  ║   Годных: ${String(deptPassed.length).padStart(3)} (${String(deptRate).padStart(3)}%) | Брак: ${String(deptInsp.length - deptPassed.length).padStart(3)} (${String(100 - deptRate).padStart(3)}%)        ║`);
  });

  console.log('  ╠══════════════════════════════════════════════════╣');

  // Статистика по инспекторам
  console.log('  ║ ПО ИНСПЕКТОРАМ:                                 ║');
  const inspectorIds = [...new Set(totalInsp.map(i => i.inspectorId))];
  inspectorIds.forEach(id => {
    const user = finalUsers.find(u => u.id === id);
    if (!user) return;
    const userInsp = totalInsp.filter(i => i.inspectorId === id);
    const userPassed = userInsp.filter(i => i.overallResult === 'pass');
    const userRate = userInsp.length > 0 ? Math.round((userPassed.length / userInsp.length) * 100) : 0;
    const name = (user.fullName || user.username).substring(0, 22).padEnd(22);
    console.log(`  ║   ${name} ${String(userInsp.length).padStart(3)} пров. | ${String(userRate).padStart(3)}% год. ║`);
  });

  console.log('  ╠══════════════════════════════════════════════════╣');

  // Статистика по партиям
  const pendingOrd = finalOrders.filter(o => o.status === 'pending');
  const inProgressOrd = finalOrders.filter(o => o.status === 'in_progress');
  const completedOrd = finalOrders.filter(o => o.status === 'completed');
  console.log('  ║ ПАРТИИ:                                         ║');
  console.log(`  ║   Ожидают: ${String(pendingOrd.length).padStart(3)} | В работе: ${String(inProgressOrd.length).padStart(3)} | Завершены: ${String(completedOrd.length).padStart(3)}║`);

  // Проверка дедлайнов
  const today = new Date();
  today.setHours(0,0,0,0);
  const overdueOrders = finalOrders.filter(o => {
    if (o.status === 'completed' || !o.deadline) return false;
    const dl = new Date(o.deadline);
    dl.setHours(0,0,0,0);
    return dl < today;
  });
  console.log(`  ║   Просроченных: ${String(overdueOrders.length).padStart(3)}                              ║`);

  console.log('  ╚══════════════════════════════════════════════════╝');

  // Валидация — проверяем что getStats вернёт корректные данные
  console.log('\n  🔎 Валидация getStats():');
  console.log('     (Перезагрузите страницу и проверьте дашборд каждой роли)');
  console.log('     Войдите как:');
  console.log('       admin_petrov / test123     — дашборд ОТК');
  console.log('       insp_ivanov / test123      — дашборд Инспектора');
  console.log('       ved_kuznetsov / test123    — дашборд ВЭД');
  console.log('       superuser / 13131313131313131313131313 — общий обзор');

  console.log('\n  ✅ Ожидаемое поведение:');
  console.log('     • Спарклайны показывают активность за 8 недель');
  console.log('     • Календарь дедлайнов отображает партии в ближайшие 14 дней');
  console.log('     • Статистика годности различается по ОТК и ВЭД');
  console.log('     • У инспектора видны назначенные партии в «Мои партии»');
  console.log('     • Бейдж уведомлений в сайдбаре показывает кол-во назначенных партий');
  console.log('     • Глобальный поиск находит шаблоны, партии, проверки');
  console.log('     • Аналитика показывает данные по поставщикам и типам');

  console.log('\n=== ГЕНЕРАЦИЯ ЗАВЕРШЕНА ===');
  console.log(`Всего создано: ${testUsers.length} пользователей, ${allNewTemplates.length} шаблонов, ${allNewOrders.length} партий, ${allNewInspections.length} проверок`);

  return {
    users: testUsers.length,
    templates: allNewTemplates.length,
    orders: allNewOrders.length,
    inspections: allNewInspections.length,
    stats: {
      overallPassRate,
      totalPassed: totalPassed.length,
      totalFailed: totalFailed.length
    }
  };
})();
