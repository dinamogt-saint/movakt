-- Tribute buyers are found by their Telegram id when they write to the bot.
CREATE INDEX purchases_telegram ON purchases(telegram_user_id);
