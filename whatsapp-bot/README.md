# Knektpay WhatsApp support bot

Answers students on WhatsApp (+233 59 476 7131), looks up their own card request status,
and hands chats to staff. It runs on the office Raspberry Pi (`ssh scrapper-pi`) in
`/opt/knektpay-bot` as the `knektpay-bot` service. Python standard library only.

- `bot.py`: webhook server, OpenAI answers, status lookup, staff handoff.
- `knowledge.md`: the facts the bot answers from. Keep it in step with the FAQ page.
- `.env.example`: settings. The real `.env` lives only on the Pi.

## How it works

1. Meta sends each WhatsApp message to the bot's webhook (`/webhook`). The bot checks
   Meta's signature with `WA_APP_SECRET` and ignores anything unsigned.
2. OpenAI writes the reply from `knowledge.md`. For "where is my card?" it calls the
   backend: `GET /api/bot/requests?phone=<sender>` with header `x-bot-key`
   (`BOT_API_KEY` on Railway = `KNEKTPAY_BOT_KEY` on the Pi). It only ever sees the
   sender's own requests, and never card numbers or CVVs.
3. "AGENT", or anything it should not handle (money taken, expired card, account
   changes), hands the chat to staff: the numbers in `ADMIN_WHATSAPP` get a message
   (and `HANDOFF_EMAIL` an email). Staff reply from their own WhatsApp to the bot:
   - `#reply 233XXXXXXXXX message` sends to the student
   - `#bot 233XXXXXXXXX` gives the chat back to the bot
   - `#list` shows chats waiting for staff
   WhatsApp only delivers to staff who messaged the bot in the last 24 hours, so
   send it `#list` at the start of each day.

## Test without WhatsApp

```sh
cd /opt/knektpay-bot && python3 bot.py chat 233200000001 "How much is the fee?"
```

`BOT_DRY_RUN=true` logs replies instead of sending them. Logs: `journalctl -u knektpay-bot -f`.

## Deploy a change

```sh
scp bot.py knowledge.md scrapper-pi:/opt/knektpay-bot/
ssh scrapper-pi sudo systemctl restart knektpay-bot
```
