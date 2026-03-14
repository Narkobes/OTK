export const config = {
  telegramToken: process.env.TELEGRAM_BOT_TOKEN || '',
  otkApiUrl: process.env.OTK_API_URL || 'http://localhost:3000',
  pollInterval: parseInt(process.env.OTK_POLL_INTERVAL) || 30000,
  deadlineWarningDays: parseInt(process.env.DEADLINE_WARNING_DAYS) || 3,
  subscribersFile: new URL('./data/subscribers.json', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'),
  webUrl: process.env.OTK_WEB_URL || process.env.OTK_API_URL || 'http://localhost:3000'
};
