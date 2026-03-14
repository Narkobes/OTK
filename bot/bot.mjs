import 'dotenv/config';
import TelegramBot from 'node-telegram-bot-api';
import { config } from './config.mjs';
import { registerCommands } from './commands.mjs';
import { startMonitor } from './monitor.mjs';

if (!config.telegramToken) {
  console.error('❌ TELEGRAM_BOT_TOKEN is required');
  console.error('Usage: TELEGRAM_BOT_TOKEN=xxx node bot.mjs');
  process.exit(1);
}

console.log('🤖 OTK Telegram Bot starting...');
console.log(`   OTK API: ${config.otkApiUrl}`);
console.log(`   Poll interval: ${config.pollInterval / 1000}s`);
console.log(`   Deadline warning: ${config.deadlineWarningDays} days`);

const bot = new TelegramBot(config.telegramToken, { polling: true });

// Register all command handlers
registerCommands(bot);

// Start monitoring OTK for changes
startMonitor(bot);

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n👋 Bot shutting down...');
  bot.stopPolling();
  process.exit(0);
});

process.on('SIGTERM', () => {
  bot.stopPolling();
  process.exit(0);
});

console.log('✅ Bot is running. Press Ctrl+C to stop.');
