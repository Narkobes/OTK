import { config } from './config.mjs';
import { getVersion, getAllData, getOrders, getInspections } from './api-client.mjs';
import { getAllSubscribers, getSubscriberByOtkId, getSubscribersByRole } from './auth.mjs';
import * as fmt from './formatters.mjs';

let previousVersion = null;
let previousSnapshot = null;
let notifiedDeadlines = new Set(); // track already notified deadline warnings

function daysUntil(dateStr) {
  if (!dateStr) return null;
  return Math.ceil((new Date(dateStr) - new Date()) / 86400000);
}

function sendToChat(bot, chatId, text) {
  try {
    bot.sendMessage(chatId, text, { parse_mode: 'HTML' }).catch(() => {});
  } catch {}
}

function sendToAdmins(bot, text) {
  const admins = getSubscribersByRole('admin', 'ved', 'superuser');
  for (const admin of admins) {
    sendToChat(bot, admin.chatId, text);
  }
}

function sendToSubscribed(bot, text) {
  const subs = getAllSubscribers();
  for (const sub of Object.values(subs)) {
    if (sub.subscribed) sendToChat(bot, sub.chatId, text);
  }
}

function sendToInspectors(bot, order, text) {
  for (const inspId of (order.assignedInspectorIds || [])) {
    const sub = getSubscriberByOtkId(inspId);
    if (sub && sub.subscribed) sendToChat(bot, sub.chatId, text);
  }
}

function detectChanges(bot, oldData, newData) {
  if (!oldData) return; // first run, skip

  const oldOrders = new Map(getOrders(oldData).map(o => [o.id, o]));
  const newOrders = getOrders(newData);
  const oldInspections = new Map(getInspections(oldData).map(i => [i.id, i]));
  const newInspections = getInspections(newData);

  // --- Order changes ---
  for (const order of newOrders) {
    const old = oldOrders.get(order.id);

    // New order
    if (!old) {
      const msg = fmt.fmtNewOrder(order);
      sendToSubscribed(bot, msg);
      sendToInspectors(bot, order, msg);
      continue;
    }

    // Status changed
    if (old.status !== order.status) {
      sendToSubscribed(bot, fmt.fmtStatusChanged(order, old.status, order.status));
    }

    // Priority changed
    if (old.priority !== order.priority) {
      const msg = fmt.fmtPriorityChanged(order, old.priority, order.priority);
      sendToSubscribed(bot, msg);
      sendToInspectors(bot, order, msg);
    }
  }

  // --- Inspection changes ---
  for (const insp of newInspections) {
    const old = oldInspections.get(insp.id);

    // Newly completed inspection
    if (insp.status === 'completed' && (!old || old.status !== 'completed')) {
      const msg = fmt.fmtInspectionCompleted(insp);

      if (insp.overallResult === 'fail') {
        // БРАК → notify all admins + VED urgently
        sendToAdmins(bot, msg);
      } else {
        // ГОДЕН → notify admins only
        sendToAdmins(bot, msg);
      }

      // Also notify the inspector who did it (confirmation)
      const inspSub = getSubscriberByOtkId(insp.inspectorId);
      if (inspSub && inspSub.subscribed) {
        sendToChat(bot, inspSub.chatId, msg);
      }
    }
  }
}

function checkDeadlines(bot, data) {
  const orders = getOrders(data).filter(o => o.status !== 'completed' && o.deadline);

  for (const order of orders) {
    const days = daysUntil(order.deadline);
    const key = `${order.id}_${days}`;

    if (days !== null && days < 0 && !notifiedDeadlines.has(`${order.id}_overdue_today`)) {
      // Overdue — notify once per day
      const todayKey = `${order.id}_overdue_today`;
      notifiedDeadlines.add(todayKey);
      const msg = fmt.fmtOverdueOrder(order, days);
      sendToAdmins(bot, msg);
      sendToInspectors(bot, order, msg);
    } else if (days !== null && days >= 0 && days <= config.deadlineWarningDays && !notifiedDeadlines.has(key)) {
      // Approaching deadline
      notifiedDeadlines.add(key);
      const msg = fmt.fmtDeadlineWarning(order, days);
      sendToAdmins(bot, msg);
      sendToInspectors(bot, order, msg);
    }
  }

  // Clean old entries (keep last 200)
  if (notifiedDeadlines.size > 200) {
    const arr = [...notifiedDeadlines];
    notifiedDeadlines = new Set(arr.slice(-100));
  }
}

async function poll(bot) {
  try {
    const version = await getVersion();

    if (previousVersion !== null && version !== previousVersion) {
      const newData = await getAllData();
      detectChanges(bot, previousSnapshot, newData);
      checkDeadlines(bot, newData);
      previousSnapshot = newData;
    } else if (previousSnapshot === null) {
      // First run — load snapshot without notifying
      previousSnapshot = await getAllData();
      checkDeadlines(bot, previousSnapshot);
    }

    previousVersion = version;
  } catch (e) {
    console.error('[monitor] Poll error:', e.message);
  }
}

export function startMonitor(bot) {
  console.log(`[monitor] Starting OTK monitor (poll every ${config.pollInterval / 1000}s)`);

  // Initial poll
  poll(bot);

  // Periodic polling
  setInterval(() => poll(bot), config.pollInterval);

  // Reset deadline notifications daily at midnight
  const resetAtMidnight = () => {
    const now = new Date();
    const next = new Date(now);
    next.setDate(next.getDate() + 1);
    next.setHours(0, 0, 0, 0);
    setTimeout(() => {
      notifiedDeadlines.clear();
      console.log('[monitor] Daily deadline notification reset');
      resetAtMidnight();
    }, next - now);
  };
  resetAtMidnight();
}
