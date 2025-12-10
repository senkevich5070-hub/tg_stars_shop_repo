import os
import logging
from aiogram import Bot, Dispatcher, types
from aiogram.types import MenuButtonWebApp, WebAppInfo

BOT_TOKEN = os.getenv("BOT_TOKEN")
WEBAPP_URL = os.getenv("WEBAPP_URL")

if not BOT_TOKEN or not WEBAPP_URL:
    print("set BOT_TOKEN and WEBAPP_URL environment variables")
    exit(1)

logging.basicConfig(level=logging.INFO)
bot = Bot(BOT_TOKEN)
dp = Dispatcher(bot)

@dp.message_handler(commands=['setmenu'])
async def setmenu(message: types.Message):
    try:
        mb = MenuButtonWebApp(text="Магазин звёзд", web_app=WebAppInfo(url=WEBAPP_URL))
        await bot.set_chat_menu_button(menu_button=mb)
        await message.reply("Кнопка меню установлена.")
    except Exception as e:
        await message.reply("Ошибка: " + str(e))

@dp.message_handler(content_types=types.ContentType.WEB_APP_DATA)
async def webapp_data_handler(message: types.Message):
    data = message.web_app_data.data
    try:
        import json
        obj = json.loads(data)
        await message.answer(f"Получены данные из WebApp: {obj}")
    except Exception as e:
        await message.answer("Ошибка парсинга данных: " + str(e))

if __name__ == '__main__':
    from aiogram import executor
    executor.start_polling(dp, skip_updates=True)
