#!/bin/bash
# ===========================================
# OTK Telegram Bot — установка и запуск
# ===========================================
# Перетащи папку bot/ на сервер, зайди в неё и выполни:
#   bash deploy.sh
# Это ЕДИНСТВЕННАЯ команда. Всё остальное скрипт сделает сам.

set -e

echo ""
echo "╔══════════════════════════════════════╗"
echo "║   OTK Telegram Bot — Установка       ║"
echo "╚══════════════════════════════════════╝"
echo ""

# ─── 1. Проверка Node.js ───
if ! command -v node &> /dev/null; then
  echo "❌ Node.js не установлен!"
  echo ""
  echo "   Установите командой:"
  echo "   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -"
  echo "   sudo apt-get install -y nodejs"
  echo ""
  exit 1
fi
echo "✅ Node.js $(node --version)"

# ─── 2. Проверка .env ───
if [ ! -f .env ]; then
  echo "❌ Файл .env не найден!"
  echo ""
  echo "   Скопируйте шаблон и заполните:"
  echo "   cp .env.example .env"
  echo "   nano .env"
  echo ""
  exit 1
fi
echo "✅ .env найден"

# ─── 3. Установка зависимостей ───
echo "📦 Установка пакетов..."
npm install --production --silent 2>/dev/null
echo "✅ Пакеты установлены"

# ─── 4. Создание папок ───
mkdir -p logs
mkdir -p data

# ─── 5. Проверка подключения к OTK ───
set -a; source .env; set +a
echo "🔗 Проверка OTK API: ${OTK_API_URL}..."
if curl -sf "${OTK_API_URL}/api/version.php" > /dev/null 2>&1; then
  echo "✅ OTK API доступен"
elif curl -sf "${OTK_API_URL}/api/data/version" > /dev/null 2>&1; then
  echo "✅ OTK API доступен"
else
  echo "⚠️  OTK API не отвечает на ${OTK_API_URL}"
  echo "   Бот запустится, но проверьте URL в .env"
fi

# ─── 6. Установка PM2 (менеджер процессов) ───
if ! command -v pm2 &> /dev/null; then
  echo "📦 Установка PM2 (автоперезапуск бота)..."
  sudo npm install -g pm2 --silent 2>/dev/null || npm install -g pm2 --silent 2>/dev/null
fi
echo "✅ PM2 $(pm2 --version 2>/dev/null || echo 'установлен')"

# ─── 7. Остановка старой версии ───
pm2 delete otk-bot 2>/dev/null || true

# ─── 8. Запуск бота ───
echo ""
echo "🚀 Запуск бота..."
pm2 start ecosystem.config.cjs
echo ""

# ─── 9. Автозапуск при перезагрузке сервера ───
pm2 save --force 2>/dev/null || true
pm2 startup 2>/dev/null | grep "sudo" | bash 2>/dev/null || true
pm2 save --force 2>/dev/null || true

# ─── Готово ───
echo "╔══════════════════════════════════════╗"
echo "║         ✅ Бот запущен!              ║"
echo "╚══════════════════════════════════════╝"
echo ""
echo "  Проверить статус:    pm2 status"
echo "  Смотреть логи:       pm2 logs otk-bot"
echo "  Перезапустить:       pm2 restart otk-bot"
echo "  Остановить:          pm2 stop otk-bot"
echo ""
echo "  Бот автоматически перезапустится"
echo "  при падении и после перезагрузки сервера."
echo ""
