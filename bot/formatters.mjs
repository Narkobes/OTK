import { config } from './config.mjs';

export function esc(text) {
  if (!text) return '';
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  const now = new Date();
  return Math.ceil((d - now) / 86400000);
}

function fmtDate(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtDateTime(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function orderLink(order) {
  return `${config.webUrl}/#/orders/${order.id}`;
}

function resultLink(inspectionId) {
  return `${config.webUrl}/#/results/${inspectionId}`;
}

function priorityIcon(priority) {
  if (priority === 'urgent') return '🔴';
  if (priority === 'high') return '🟡';
  return '🟢';
}

function resultIcon(result) {
  return result === 'pass' ? '✅' : '❌';
}

// ===================== Notifications =====================

export function fmtNewOrder(order) {
  const totalUnits = order.items.reduce((s, it) => s + (it.units?.length || 0), 0);
  const urgentItems = order.items.filter(it => it.priority === 'urgent').length;
  const days = daysUntil(order.deadline);
  const deadlineStr = order.deadline ? `${fmtDate(order.deadline)} (${days > 0 ? days + ' дн.' : 'просрочена!'})` : '—';
  const urgentNote = urgentItems > 0 ? ` (🔴 ${urgentItems} срочных)` : '';

  return `📦 <b>Новая партия: ${esc(order.contractNumber)}</b>
Поставщик: ${esc(order.supplier)}
Позиций: ${order.items.length}${urgentNote}
Единиц: ${totalUnits}
Приоритет: ${priorityIcon(order.priority)} ${esc(order.priority)}
Дедлайн: ${deadlineStr}`;
}

export function fmtDeadlineWarning(order, days) {
  const totalUnits = order.items.reduce((s, it) => s + (it.units?.length || 0), 0);
  const doneUnits = order.items.reduce((s, it) =>
    s + (it.units?.filter(u => u.status === 'completed').length || 0), 0);
  const pct = totalUnits > 0 ? Math.round(doneUnits / totalUnits * 100) : 0;

  return `⏰ <b>Дедлайн через ${days} дн!</b>
Партия: ${esc(order.contractNumber)}
Поставщик: ${esc(order.supplier)}
Прогресс: ${doneUnits}/${totalUnits} единиц (${pct}%)`;
}

export function fmtOverdueOrder(order, daysLate) {
  return `⚠️ <b>Партия просрочена на ${Math.abs(daysLate)} дн!</b>
Партия: ${esc(order.contractNumber)}
Поставщик: ${esc(order.supplier)}
Дедлайн был: ${fmtDate(order.deadline)}`;
}

export function fmtInspectionCompleted(inspection) {
  const icon = resultIcon(inspection.overallResult);
  const result = inspection.overallResult === 'pass' ? 'ГОДЕН' : 'БРАК';

  let details = `${icon} <b>${esc(result)} — ${esc(inspection.templateName)}</b>
Серийный №: ${esc(inspection.productInfo?.serialNumber || '—')}
Инспектор: ${esc(inspection.inspectorName)}
Время: ${fmtDateTime(inspection.completedAt)}`;

  if (inspection.overallResult === 'fail' && inspection.sections) {
    const failedParams = [];
    for (const sec of inspection.sections) {
      for (const m of (sec.measurements || [])) {
        if (m.result === 'fail') {
          failedParams.push(`  • ${esc(m.name)}: факт ${esc(String(m.actualValue))} ${esc(m.unit || '')} (откл. ${m.deviation > 0 ? '+' : ''}${m.deviation})`);
        }
      }
    }
    if (failedParams.length > 0) {
      details += '\n\nОтклонения:\n' + failedParams.slice(0, 5).join('\n');
      if (failedParams.length > 5) details += `\n  ... и ещё ${failedParams.length - 5}`;
    }
  }

  return details;
}

export function fmtPriorityChanged(order, oldPriority, newPriority) {
  return `🔔 <b>Приоритет изменён</b>
Партия: ${esc(order.contractNumber)}
${priorityIcon(oldPriority)} ${esc(oldPriority)} → ${priorityIcon(newPriority)} ${esc(newPriority)}`;
}

export function fmtStatusChanged(order, oldStatus, newStatus) {
  const statusLabels = { pending: 'Ожидает', in_progress: 'В работе', completed: 'Завершена' };
  return `🔔 <b>Статус партии изменён</b>
Партия: ${esc(order.contractNumber)}
${esc(statusLabels[oldStatus] || oldStatus)} → ${esc(statusLabels[newStatus] || newStatus)}`;
}

// ===================== Commands =====================

export function fmtStatus(data) {
  const orders = (data.otk_orders || []).filter(o => !o._deleted);
  const inspections = (data.otk_inspections || []).filter(i => !i._deleted);
  const active = orders.filter(o => o.status !== 'completed');
  const overdue = active.filter(o => o.deadline && daysUntil(o.deadline) < 0);
  const urgent = active.filter(o => o.priority === 'urgent');
  const totalInsp = inspections.filter(i => i.status === 'completed').length;
  const failInsp = inspections.filter(i => i.overallResult === 'fail').length;
  const passRate = totalInsp > 0 ? Math.round((totalInsp - failInsp) / totalInsp * 100) : 0;

  return `📊 <b>Сводка системы ОТК</b>

📦 Партий в работе: <b>${active.length}</b>
🔴 Срочных: <b>${urgent.length}</b>
⚠️ Просрочено: <b>${overdue.length}</b>

✅ Всего проверок: <b>${totalInsp}</b>
❌ Брак: <b>${failInsp}</b>
📈 Процент годности: <b>${passRate}%</b>`;
}

export function fmtOrdersList(orders) {
  if (orders.length === 0) return '📦 Активных партий нет';

  const lines = orders.slice(0, 15).map(o => {
    const totalUnits = o.items.reduce((s, it) => s + (it.units?.length || 0), 0);
    const doneUnits = o.items.reduce((s, it) =>
      s + (it.units?.filter(u => u.status === 'completed').length || 0), 0);
    const days = daysUntil(o.deadline);
    const deadlineNote = days !== null ? (days < 0 ? ` ⚠️${Math.abs(days)}д просроч.` : ` ${days}д`) : '';
    return `${priorityIcon(o.priority)} ${esc(o.contractNumber)} — ${esc(o.supplier)} | ${doneUnits}/${totalUnits}${deadlineNote}`;
  });

  return `📦 <b>Активные партии (${orders.length}):</b>\n\n` + lines.join('\n');
}

export function fmtOrderDetail(order) {
  const totalUnits = order.items.reduce((s, it) => s + (it.units?.length || 0), 0);
  const doneUnits = order.items.reduce((s, it) =>
    s + (it.units?.filter(u => u.status === 'completed').length || 0), 0);
  const pct = totalUnits > 0 ? Math.round(doneUnits / totalUnits * 100) : 0;
  const days = daysUntil(order.deadline);
  const statusLabels = { pending: 'Ожидает', in_progress: 'В работе', completed: 'Завершена' };

  let text = `📦 <b>Партия: ${esc(order.contractNumber)}</b>
Поставщик: ${esc(order.supplier)}
Статус: ${esc(statusLabels[order.status] || order.status)}
Приоритет: ${priorityIcon(order.priority)} ${esc(order.priority)}
Дедлайн: ${order.deadline ? fmtDate(order.deadline) + (days !== null ? ` (${days > 0 ? days + ' дн.' : Math.abs(days) + ' дн. просрочено!'})` : '') : '—'}
Прогресс: ${doneUnits}/${totalUnits} единиц (${pct}%)

<b>Позиции:</b>`;

  for (const item of order.items) {
    const done = (item.units || []).filter(u => u.status === 'completed').length;
    const total = (item.units || []).length;
    const fail = (item.units || []).filter(u => u.result === 'fail').length;
    const failNote = fail > 0 ? ` ❌${fail}` : '';
    text += `\n${priorityIcon(item.priority || 'normal')} ${esc(item.nomenclatureId || '?')} — ${esc(item.nomenclatureName || item.templateName)} | ${done}/${total}${failNote}`;
  }

  return text;
}

export function fmtMyTasks(orders, userId) {
  const tasks = [];
  for (const order of orders) {
    if (!order.assignedInspectorIds?.includes(userId)) continue;
    for (const item of order.items) {
      const pending = (item.units || []).filter(u => u.status === 'pending').length;
      if (pending > 0) {
        tasks.push({ order, item, pending });
      }
    }
  }

  if (tasks.length === 0) return '✅ Все проверки выполнены! Нет назначенных задач.';

  const lines = tasks.slice(0, 15).map(t =>
    `• ${esc(t.order.contractNumber)} → ${esc(t.item.nomenclatureName || t.item.templateName)}: <b>${t.pending} шт.</b>`
  );

  return `🔍 <b>Ваши назначенные проверки:</b>\n\n` + lines.join('\n');
}

export function fmtFails(inspections) {
  const fails = inspections
    .filter(i => i.overallResult === 'fail' && i.status === 'completed' && !i.superseded)
    .slice(0, 15);

  if (fails.length === 0) return '✅ Забракованных единиц без перепроверки нет.';

  const lines = fails.map(i =>
    `❌ ${esc(i.templateName)} — ${esc(i.productInfo?.serialNumber || '?')} (${fmtDate(i.completedAt)})`
  );

  return `❌ <b>Забракованные единицы (${fails.length}):</b>\n\n` + lines.join('\n');
}

export function fmtHelp(role) {
  let text = `🤖 <b>Команды бота ОТК:</b>

/status — Общая сводка
/orders — Список активных партий
/order &lt;номер&gt; — Детали партии
/my — Мои назначенные проверки
/fails — Забракованные единицы
/subscribe — Подписаться на уведомления
/unsubscribe — Отписаться
/logout — Выйти из аккаунта
/help — Эта справка`;

  if (role === 'admin' || role === 'ved' || role === 'superuser') {
    text += `

<b>Управление (админ):</b>
/priority &lt;id&gt; &lt;urgent|high|normal&gt; — Сменить приоритет
/assign &lt;id&gt; &lt;username&gt; — Назначить инспектора`;
  }

  return text;
}
