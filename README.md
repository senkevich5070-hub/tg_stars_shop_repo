# Магазин звёзд — Telegram Mini App (WebApp) + Backend + Bot

В проекте:
- `public/index.html` — WebApp (frontend). Открывается через кнопку в боте.
- `server.js` — Node.js (Express) + SQLite: проверка initData, сессии, баланс, покупки, переводы.
- `bot_aiogram.py` — пример бота на aiogram для установки кнопки меню и приёма web_app_data.
- `.env.example` — пример переменных окружения.

## Быстрый старт (локально)
1. Скопируй `.env.example` в `.env` и заполнить `BOT_TOKEN` и `WEBAPP_URL`.
2. Установи зависимости и запусти сервер:
   ```bash
   npm install
   npm start
   ```
3. Запусти бот (опционально):
   ```bash
   python3 -m venv venv
   source venv/bin/activate
   pip install aiogram requests
   export BOT_TOKEN="<твой токен>"
   export WEBAPP_URL="https://yourdomain.com/index.html"
   python bot_aiogram.py
   ```
4. В личном чате с ботом используй `/setmenu` чтобы установить кнопку меню.

## Важные заметки по безопасности и продакшену
- Разворачивайте только на HTTPS (nginx, Vercel, Render, Heroku и т.п.).
- Для реальных оплат интегрируйте Stripe/PayPal и давайте звезды только после подтверждённого платежа (webhook).
- Храните секреты в окружении, не в коде.
- Улучши проверку и rate-limits для предотвращения мошенничества.

## Что дальше / улучшения
- Подключение Stripe: добавьте route `/api/create-payment-intent` и webhook `/api/payment-hook`.
- Админ-панель для управления пользователями и ладдеров.
- UI/UX: товары, описания, кастомные подарки.

