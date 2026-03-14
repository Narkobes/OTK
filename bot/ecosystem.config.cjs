module.exports = {
  apps: [{
    name: 'otk-bot',
    script: 'bot.mjs',
    cwd: __dirname,
    env_file: '.env',
    watch: false,
    autorestart: true,
    max_restarts: 10,
    restart_delay: 5000,
    max_memory_restart: '200M',
    log_date_format: 'YYYY-MM-DD HH:mm:ss',
    error_file: './logs/error.log',
    out_file: './logs/out.log',
    merge_logs: true
  }]
};
