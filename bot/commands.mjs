import { getAllData, getOrders, getInspections, getUsers, syncData } from './api-client.mjs';
import { authenticate, linkUser, unlinkUser, getSubscriber, setSubscribed } from './auth.mjs';
import * as fmt from './formatters.mjs';

// Pending login state: chatId → 'awaiting_username' | 'awaiting_password'
const loginState = new Map();
const loginData = new Map();

function requireAuth(chatId) {
  const sub = getSubscriber(chatId);
  if (!sub) return null;
  return sub;
}

function isAdmin(sub) {
  return ['admin', 'ved', 'superuser'].includes(sub.role);
}

// Reply keyboard for regular users
const userKeyboard = {
  keyboard: [
    ['📊 Сводка', '📦 Партии'],
    ['🔍 Мои задачи', '❌ Брак'],
    ['🔔 Подписка', '❓ Помощь']
  ],
  resize_keyboard: true,
  persistent: true
};

// Reply keyboard for admins
const adminKeyboard = {
  keyboard: [
    ['📊 Сводка', '📦 Партии'],
    ['🔍 Мои задачи', '❌ Брак'],
    ['🔔 Подписка', '❓ Помощь'],
    ['🔕 Отписка', '🚪 Выход']
  ],
  resize_keyboard: true,
  persistent: true
};

function getKeyboard(chatId) {
  const sub = getSubscriber(chatId);
  if (!sub) return { remove_keyboard: true };
  return isAdmin(sub) ? adminKeyboard : userKeyboard;
}

/** Safe send with error catch and reply keyboard */
function send(bot, chatId, text, html = true, extraOpts = {}) {
  const opts = {
    ...(html ? { parse_mode: 'HTML' } : {}),
    reply_markup: getKeyboard(chatId),
    ...extraOpts
  };
  return bot.sendMessage(chatId, text, opts).catch(err => {
    console.error('[send] Error:', err.message);
    // Retry without formatting
    bot.sendMessage(chatId, text.replace(/<[^>]+>/g, ''), { reply_markup: getKeyboard(chatId) }).catch(() => {});
  });
}

/** Send without keyboard (for login flow) */
function sendPlain(bot, chatId, text) {
  return bot.sendMessage(chatId, text).catch(err => {
    console.error('[send] Error:', err.message);
  });
}

export function registerCommands(bot) {

  // ===================== /start =====================
  bot.onText(/\/start/, (msg) => {
    const sub = getSubscriber(msg.chat.id);
    if (sub) {
      send(bot, msg.chat.id, `Вы уже авторизованы как <b>${fmt.esc(sub.fullName)}</b> (${fmt.esc(sub.role)}).\nИспользуйте /help для списка команд.`);
      return;
    }
    sendPlain(bot, msg.chat.id, '🔐 Введите ваш логин в системе ОТК:');
    loginState.set(msg.chat.id, 'awaiting_username');
  });

  // ===================== /logout =====================
  bot.onText(/\/logout/, (msg) => {
    const sub = getSubscriber(msg.chat.id);
    if (!sub) {
      sendPlain(bot, msg.chat.id, 'Вы не авторизованы. Используйте /start');
      return;
    }
    unlinkUser(msg.chat.id);
    bot.sendMessage(msg.chat.id, '👋 Вы вышли из аккаунта. Для повторного входа используйте /start', {
      reply_markup: { remove_keyboard: true }
    }).catch(() => {});
  });

  // ===================== /status =====================
  bot.onText(/\/status/, async (msg) => {
    if (!requireAuth(msg.chat.id)) {
      sendPlain(bot, msg.chat.id, '🔐 Сначала авторизуйтесь: /start');
      return;
    }
    try {
      const data = await getAllData();
      send(bot, msg.chat.id, fmt.fmtStatus(data));
    } catch (e) {
      send(bot, msg.chat.id, '❌ Ошибка подключения к ОТК: ' + e.message, false);
    }
  });

  // ===================== /orders =====================
  bot.onText(/\/orders$/, async (msg) => {
    if (!requireAuth(msg.chat.id)) {
      sendPlain(bot, msg.chat.id, '🔐 Сначала авторизуйтесь: /start');
      return;
    }
    try {
      const data = await getAllData();
      const orders = getOrders(data).filter(o => o.status !== 'completed');
      orders.sort((a, b) => {
        const pw = { urgent: 0, high: 1, normal: 2 };
        return (pw[a.priority] || 2) - (pw[b.priority] || 2);
      });
      send(bot, msg.chat.id, fmt.fmtOrdersList(orders));
    } catch (e) {
      send(bot, msg.chat.id, '❌ Ошибка: ' + e.message, false);
    }
  });

  // ===================== /order <number> =====================
  bot.onText(/\/order (.+)/, async (msg, match) => {
    if (!requireAuth(msg.chat.id)) {
      sendPlain(bot, msg.chat.id, '🔐 Сначала авторизуйтесь: /start');
      return;
    }
    try {
      const data = await getAllData();
      const search = match[1].trim().toLowerCase();
      const order = getOrders(data).find(o =>
        o.contractNumber?.toLowerCase().includes(search) || o.id === search
      );
      if (!order) {
        send(bot, msg.chat.id, '❌ Партия не найдена: ' + match[1], false);
        return;
      }
      send(bot, msg.chat.id, fmt.fmtOrderDetail(order));
    } catch (e) {
      send(bot, msg.chat.id, '❌ Ошибка: ' + e.message, false);
    }
  });

  // ===================== /my =====================
  bot.onText(/\/my/, async (msg) => {
    const sub = requireAuth(msg.chat.id);
    if (!sub) {
      sendPlain(bot, msg.chat.id, '🔐 Сначала авторизуйтесь: /start');
      return;
    }
    try {
      const data = await getAllData();
      const orders = getOrders(data).filter(o => o.status !== 'completed');
      send(bot, msg.chat.id, fmt.fmtMyTasks(orders, sub.otkUserId));
    } catch (e) {
      send(bot, msg.chat.id, '❌ Ошибка: ' + e.message, false);
    }
  });

  // ===================== /fails =====================
  bot.onText(/\/fails/, async (msg) => {
    if (!requireAuth(msg.chat.id)) {
      sendPlain(bot, msg.chat.id, '🔐 Сначала авторизуйтесь: /start');
      return;
    }
    try {
      const data = await getAllData();
      const inspections = getInspections(data);
      send(bot, msg.chat.id, fmt.fmtFails(inspections));
    } catch (e) {
      send(bot, msg.chat.id, '❌ Ошибка: ' + e.message, false);
    }
  });

  // ===================== /priority <id> <level> =====================
  bot.onText(/\/priority (.+?) (urgent|high|normal)/, async (msg, match) => {
    const sub = requireAuth(msg.chat.id);
    if (!sub || !isAdmin(sub)) {
      send(bot, msg.chat.id, '⛔ Только для администраторов', false);
      return;
    }
    try {
      const data = await getAllData();
      const search = match[1].trim().toLowerCase();
      const order = getOrders(data).find(o =>
        o.contractNumber?.toLowerCase().includes(search) || o.id === search
      );
      if (!order) {
        send(bot, msg.chat.id, '❌ Партия не найдена: ' + match[1], false);
        return;
      }
      order.priority = match[2];
      order._updatedAt = new Date().toISOString();
      await syncData({ otk_orders: [order] });
      send(bot, msg.chat.id, `✅ Приоритет партии ${order.contractNumber} изменён на ${match[2]}`, false);
    } catch (e) {
      send(bot, msg.chat.id, '❌ Ошибка: ' + e.message, false);
    }
  });

  // ===================== /assign <order> <username> =====================
  bot.onText(/\/assign (.+?) (.+)/, async (msg, match) => {
    const sub = requireAuth(msg.chat.id);
    if (!sub || !isAdmin(sub)) {
      send(bot, msg.chat.id, '⛔ Только для администраторов', false);
      return;
    }
    try {
      const data = await getAllData();
      const search = match[1].trim().toLowerCase();
      const order = getOrders(data).find(o =>
        o.contractNumber?.toLowerCase().includes(search) || o.id === search
      );
      if (!order) {
        send(bot, msg.chat.id, '❌ Партия не найдена: ' + match[1], false);
        return;
      }
      const username = match[2].trim();
      const user = getUsers(data).find(u => u.username === username);
      if (!user) {
        send(bot, msg.chat.id, '❌ Пользователь не найден: ' + username, false);
        return;
      }
      if (!order.assignedInspectorIds) order.assignedInspectorIds = [];
      if (!order.assignedInspectorIds.includes(user.id)) {
        order.assignedInspectorIds.push(user.id);
      }
      order._updatedAt = new Date().toISOString();
      await syncData({ otk_orders: [order] });
      send(bot, msg.chat.id, `✅ ${user.fullName} назначен на партию ${order.contractNumber}`, false);
    } catch (e) {
      send(bot, msg.chat.id, '❌ Ошибка: ' + e.message, false);
    }
  });

  // ===================== /subscribe & /unsubscribe =====================
  bot.onText(/\/subscribe/, (msg) => {
    const sub = getSubscriber(msg.chat.id);
    if (!sub) {
      sendPlain(bot, msg.chat.id, '🔐 Сначала авторизуйтесь: /start');
      return;
    }
    setSubscribed(msg.chat.id, true);
    send(bot, msg.chat.id, '🔔 Уведомления включены', false);
  });

  bot.onText(/\/unsubscribe/, (msg) => {
    const sub = getSubscriber(msg.chat.id);
    if (!sub) return;
    setSubscribed(msg.chat.id, false);
    send(bot, msg.chat.id, '🔕 Уведомления отключены', false);
  });

  // ===================== /help =====================
  bot.onText(/\/help/, (msg) => {
    const sub = getSubscriber(msg.chat.id);
    send(bot, msg.chat.id, fmt.fmtHelp(sub?.role));
  });

  // ===================== Button text handler =====================
  const buttonMap = {
    '📊 Сводка': '/status',
    '📦 Партии': '/orders',
    '🔍 Мои задачи': '/my',
    '❌ Брак': '/fails',
    '🔔 Подписка': '/subscribe',
    '🔕 Отписка': '/unsubscribe',
    '❓ Помощь': '/help',
    '🚪 Выход': '/logout'
  };

  // ===================== Login flow + button handler (plain text) =====================
  bot.on('message', async (msg) => {
    if (!msg.text) return;
    if (msg.text.startsWith('/')) return;

    const chatId = msg.chat.id;
    const state = loginState.get(chatId);

    // Login flow
    if (state === 'awaiting_username') {
      loginData.set(chatId, { username: msg.text.trim() });
      loginState.set(chatId, 'awaiting_password');
      sendPlain(bot, chatId, '🔑 Введите пароль:');
      try { bot.deleteMessage(chatId, msg.message_id); } catch {}
      return;
    }

    if (state === 'awaiting_password') {
      const ld = loginData.get(chatId);
      try { bot.deleteMessage(chatId, msg.message_id); } catch {}

      try {
        const data = await getAllData();
        const result = authenticate(ld.username, msg.text.trim(), data);
        if (result.ok) {
          linkUser(chatId, result.user);
          send(bot, chatId, `✅ Авторизация успешна!\n\nДобро пожаловать, <b>${fmt.esc(result.user.fullName)}</b> (${fmt.esc(result.user.role)}).\n\nИспользуйте кнопки внизу или /help для списка команд.`);
        } else {
          sendPlain(bot, chatId, '❌ ' + result.error + '\nПопробуйте /start снова');
        }
      } catch (e) {
        sendPlain(bot, chatId, '❌ Ошибка подключения к ОТК: ' + e.message);
      }

      loginState.delete(chatId);
      loginData.delete(chatId);
      return;
    }

    // Button text → command mapping
    const cmd = buttonMap[msg.text];
    if (cmd) {
      // Simulate command by emitting the text as if user typed the command
      msg.text = cmd;
      bot.emit('text', msg);
    }
  });
}
