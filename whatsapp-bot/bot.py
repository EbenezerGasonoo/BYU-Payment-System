#!/usr/bin/env python3
"""Knektpay WhatsApp support bot.

Receives WhatsApp Cloud API webhooks, answers students with OpenAI using the
Knektpay facts in knowledge.md, looks up a student's own card requests from the
Knektpay backend (matched by the WhatsApp number the message came from), and
hands a chat to staff when asked.

Standard library only, so it runs on a Raspberry Pi 1.

Usage:
  python3 bot.py serve                       run the webhook server
  python3 bot.py chat <wa_id> <text...>      test a message locally (no WhatsApp)
"""
import hashlib
import hmac
import json
import os
import re
import smtplib
import sqlite3
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from email.message import EmailMessage
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))


# ---------------------------------------------------------------- settings
def load_env(path):
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


load_env(os.path.join(HERE, ".env"))


def env(name, default=""):
    return os.environ.get(name, default).strip()


def env_bool(name, default=False):
    return env(name, str(default)).lower() in ("1", "true", "yes", "on")


CFG = {
    "bind": env("BIND", "127.0.0.1"),
    "port": int(env("PORT", "8090")),
    "dry_run": env_bool("BOT_DRY_RUN", True),
    "verify_token": env("WA_VERIFY_TOKEN"),
    "app_secret": env("WA_APP_SECRET"),
    "access_token": env("WA_ACCESS_TOKEN"),
    "phone_number_id": env("WA_PHONE_NUMBER_ID"),
    "graph_version": env("WA_GRAPH_VERSION", "v21.0"),
    "openai_key": env("OPENAI_API_KEY"),
    "openai_model": env("OPENAI_MODEL", "gpt-4o-mini"),
    "api_url": env("KNEKTPAY_API_URL", "https://byupay.up.railway.app").rstrip("/"),
    "bot_key": env("KNEKTPAY_BOT_KEY"),
    "admins": {re.sub(r"\D", "", a) for a in env("ADMIN_WHATSAPP").split(",") if a.strip()},
    "human_hold_hours": float(env("HUMAN_HOLD_HOURS", "12")),
    "smtp_host": env("SMTP_HOST"),
    "smtp_port": int(env("SMTP_PORT", "587")),
    "smtp_user": env("SMTP_USER"),
    "smtp_password": env("SMTP_PASSWORD"),
    "handoff_email": env("HANDOFF_EMAIL"),
    "db_path": env("BOT_DB", os.path.join(HERE, "data", "bot.db")),
    "max_per_hour": int(env("MAX_MESSAGES_PER_HOUR", "40")),
}

with open(os.path.join(HERE, "knowledge.md"), encoding="utf-8") as fh:
    KNOWLEDGE = fh.read()


def log(*parts):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *parts, flush=True)


# ---------------------------------------------------------------- storage
DB_LOCK = threading.Lock()


def db():
    os.makedirs(os.path.dirname(CFG["db_path"]), exist_ok=True)
    conn = sqlite3.connect(CFG["db_path"])
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with DB_LOCK, db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, at REAL);
            CREATE TABLE IF NOT EXISTS chats (
                wa_id TEXT PRIMARY KEY, name TEXT, mode TEXT DEFAULT 'bot',
                human_until REAL DEFAULT 0, updated REAL);
            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT, wa_id TEXT, role TEXT,
                text TEXT, at REAL);
            CREATE INDEX IF NOT EXISTS messages_wa ON messages (wa_id, at);
            """
        )


def first_time_seen(message_id):
    with DB_LOCK, db() as conn:
        try:
            conn.execute("INSERT INTO seen (id, at) VALUES (?, ?)", (message_id, time.time()))
            conn.execute("DELETE FROM seen WHERE at < ?", (time.time() - 7 * 86400,))
            return True
        except sqlite3.IntegrityError:
            return False


def save_message(wa_id, role, text):
    with DB_LOCK, db() as conn:
        conn.execute("INSERT INTO messages (wa_id, role, text, at) VALUES (?, ?, ?, ?)",
                     (wa_id, role, text, time.time()))


def history(wa_id, limit=10):
    with DB_LOCK, db() as conn:
        rows = conn.execute(
            "SELECT role, text FROM messages WHERE wa_id = ? AND at > ? ORDER BY at DESC LIMIT ?",
            (wa_id, time.time() - 2 * 86400, limit)).fetchall()
    return [{"role": r["role"], "content": r["text"]} for r in reversed(rows)]


def messages_last_hour(wa_id):
    with DB_LOCK, db() as conn:
        return conn.execute("SELECT COUNT(*) FROM messages WHERE wa_id = ? AND role = 'user' AND at > ?",
                            (wa_id, time.time() - 3600)).fetchone()[0]


def get_chat(wa_id):
    with DB_LOCK, db() as conn:
        row = conn.execute("SELECT * FROM chats WHERE wa_id = ?", (wa_id,)).fetchone()
    return dict(row) if row else None


def set_chat(wa_id, name=None, mode=None, human_until=None):
    chat = get_chat(wa_id) or {"name": None, "mode": "bot", "human_until": 0}
    with DB_LOCK, db() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO chats (wa_id, name, mode, human_until, updated) VALUES (?, ?, ?, ?, ?)",
            (wa_id, name or chat["name"], mode or chat["mode"],
             chat["human_until"] if human_until is None else human_until, time.time()))


def waiting_for_staff():
    with DB_LOCK, db() as conn:
        rows = conn.execute("SELECT wa_id, name, human_until FROM chats WHERE mode = 'human' AND human_until > ?",
                            (time.time(),)).fetchall()
    return [dict(r) for r in rows]


# ---------------------------------------------------------------- outbound
def http_json(url, payload=None, headers=None, timeout=30, method=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method or ("POST" if data else "GET"))
    req.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode() or "{}")


def send_whatsapp(to, text):
    text = text.strip()[:4000]
    if CFG["dry_run"] or not (CFG["access_token"] and CFG["phone_number_id"]):
        log(f"[dry-run] to {to}: {text}")
        return True
    url = f"https://graph.facebook.com/{CFG['graph_version']}/{CFG['phone_number_id']}/messages"
    try:
        http_json(url, {"messaging_product": "whatsapp", "to": to, "type": "text",
                        "text": {"body": text, "preview_url": False}},
                  {"Authorization": f"Bearer {CFG['access_token']}"})
        return True
    except urllib.error.HTTPError as err:
        log(f"send to {to} failed: {err.code} {err.read()[:300]!r}")
    except Exception as err:  # network trouble must not kill the bot
        log(f"send to {to} failed: {err}")
    return False


def send_email(subject, body):
    if not (CFG["smtp_host"] and CFG["handoff_email"]):
        return False
    try:
        msg = EmailMessage()
        msg["Subject"], msg["From"], msg["To"] = subject, CFG["smtp_user"] or CFG["handoff_email"], CFG["handoff_email"]
        msg.set_content(body)
        with smtplib.SMTP(CFG["smtp_host"], CFG["smtp_port"], timeout=20) as s:
            s.starttls()
            if CFG["smtp_user"]:
                s.login(CFG["smtp_user"], CFG["smtp_password"])
            s.send_message(msg)
        return True
    except Exception as err:
        log(f"handoff email failed: {err}")
        return False


def notify_staff(text):
    """Tell staff on WhatsApp; WhatsApp only delivers if the staff member messaged
    the bot in the last 24 hours, so email is sent as well when configured."""
    for admin in CFG["admins"]:
        send_whatsapp(admin, text)
    send_email("Knektpay WhatsApp: a student needs a person", text)


# ---------------------------------------------------------------- tools
def lookup_requests(wa_id):
    if not CFG["bot_key"]:
        return {"available": False, "reason": "status lookup is not set up yet"}
    url = f"{CFG['api_url']}/api/bot/requests?" + urllib.parse.urlencode({"phone": wa_id})
    try:
        return http_json(url, headers={"x-bot-key": CFG["bot_key"]}, timeout=20)
    except urllib.error.HTTPError as err:
        return {"available": False, "reason": f"backend answered {err.code}"}
    except Exception as err:
        return {"available": False, "reason": f"backend unreachable: {err}"}


def hand_to_staff(wa_id, reason):
    chat = get_chat(wa_id) or {}
    until = time.time() + CFG["human_hold_hours"] * 3600
    set_chat(wa_id, mode="human", human_until=until)
    recent = "\n".join(f"{m['role']}: {m['content']}" for m in history(wa_id, 6))
    notify_staff(
        f"Student {chat.get('name') or ''} (+{wa_id}) needs a person.\nReason: {reason}\n\n"
        f"Recent messages:\n{recent}\n\nReply with:  #reply {wa_id} your message\n"
        f"Give the chat back to the bot with:  #bot {wa_id}")
    return {"handed_over": True}


TOOLS = [
    {"type": "function", "function": {
        "name": "get_my_requests",
        "description": "Look up this student's own Knektpay card requests and their status, using the "
                       "WhatsApp number the message came from. Use when they ask about their request, "
                       "payment, card or refund.",
        "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {
        "name": "talk_to_human",
        "description": "Hand this chat to Knektpay staff. Use when the student asks for a person, is upset, "
                       "reports money taken without a card, a failed or double payment, an expired unused "
                       "card, wants account details changed, or anything you cannot answer from the facts.",
        "parameters": {"type": "object", "properties": {
            "reason": {"type": "string", "description": "One line for staff on what the student needs."}},
            "required": ["reason"]}}},
]

SYSTEM_PROMPT = f"""You are the Knektpay support assistant on WhatsApp.
Answer only from the Knektpay facts below and from tool results. If you are not sure, say so and offer a person.
Rules:
- Short, friendly WhatsApp replies (1 to 4 short sentences). Reply in the language the student writes in.
- Never ask for, repeat or send card numbers, CVV, passwords, PINs or Mobile Money PINs. Card details are only in the dashboard.
- Never promise refunds, timelines or exceptions beyond the facts. Do not invent request details.
- For questions about their own request, payment or card, call get_my_requests first.
- If the lookup is unavailable, say you can't check right now, point them to their dashboard, and offer to pass them to a person (reply AGENT).
- If the lookup finds no account for this number, tell them it checks the phone or WhatsApp number on their Knektpay account, and offer a person.
- Call talk_to_human for the cases its description lists. After handing over, tell the student a team member will reply here during support hours.
- Do not discuss topics unrelated to Knektpay.

Knektpay facts:
{KNOWLEDGE}"""


def ask_ai(wa_id, name):
    if not CFG["openai_key"]:
        return None
    msgs = [{"role": "system", "content": SYSTEM_PROMPT + f"\nThe student's WhatsApp name is: {name or 'unknown'}."}]
    msgs += history(wa_id)
    for _ in range(3):
        try:
            out = http_json("https://api.openai.com/v1/chat/completions",
                            {"model": CFG["openai_model"], "messages": msgs, "tools": TOOLS,
                             "temperature": 0.2, "max_tokens": 350},
                            {"Authorization": f"Bearer {CFG['openai_key']}"}, timeout=60)
        except Exception as err:
            log(f"openai failed: {err}")
            return None
        msg = out["choices"][0]["message"]
        calls = msg.get("tool_calls") or []
        if not calls:
            return (msg.get("content") or "").strip() or None
        msgs.append(msg)
        for call in calls:
            fn = call["function"]["name"]
            try:
                args = json.loads(call["function"].get("arguments") or "{}")
            except ValueError:
                args = {}
            if fn == "get_my_requests":
                result = lookup_requests(wa_id)
            elif fn == "talk_to_human":
                result = hand_to_staff(wa_id, args.get("reason", "asked for a person"))
            else:
                result = {"error": "unknown tool"}
            msgs.append({"role": "tool", "tool_call_id": call["id"], "content": json.dumps(result)[:6000]})
    return None


# ---------------------------------------------------------------- message handling
HUMAN_WORDS = re.compile(r"^\s*(agent|human|person|staff|support|customer care|talk to (someone|a person))\s*[.!?]*\s*$", re.I)
FALLBACK = ("Sorry, I can't answer that right now. Reply AGENT and a Knektpay team member will help you "
            "here (Mon to Fri, 9:00 to 17:00 GMT).")


def handle_admin(wa_id, text):
    parts = text.strip().split(maxsplit=2)
    cmd = parts[0].lower() if parts else ""
    if cmd == "#reply" and len(parts) == 3:
        target = re.sub(r"\D", "", parts[1])
        set_chat(target, mode="human", human_until=time.time() + CFG["human_hold_hours"] * 3600)
        save_message(target, "assistant", parts[2])
        ok = send_whatsapp(target, parts[2])
        send_whatsapp(wa_id, f"Sent to +{target}." if ok else f"Could not send to +{target} (outside 24h window?).")
    elif cmd == "#bot" and len(parts) >= 2:
        target = re.sub(r"\D", "", parts[1])
        set_chat(target, mode="bot", human_until=0)
        send_whatsapp(wa_id, f"+{target} is back with the bot.")
    elif cmd == "#list":
        waiting = waiting_for_staff()
        send_whatsapp(wa_id, "\n".join(f"+{c['wa_id']} {c['name'] or ''}" for c in waiting) or "No chats waiting.")
    else:
        send_whatsapp(wa_id, "Staff commands:\n#reply <number> <message>\n#bot <number>  (give back to the bot)\n"
                             "#list  (chats waiting for staff)\nMessaging me also keeps your 24h window open for alerts.")


def handle_text(wa_id, name, text):
    wa_id = re.sub(r"\D", "", wa_id)
    if wa_id in CFG["admins"] and text.strip().startswith("#") or (wa_id in CFG["admins"] and text.strip().lower() == "help"):
        return handle_admin(wa_id, text)

    set_chat(wa_id, name=name)
    if messages_last_hour(wa_id) >= CFG["max_per_hour"]:
        log(f"rate limit hit for {wa_id}")
        return
    save_message(wa_id, "user", text)

    chat = get_chat(wa_id)
    if chat["mode"] == "human" and chat["human_until"] > time.time():
        notify_staff(f"+{wa_id} {name or ''}: {text}\n(#reply {wa_id} ...)")
        return
    if chat["mode"] == "human":
        set_chat(wa_id, mode="bot", human_until=0)

    if HUMAN_WORDS.match(text):
        hand_to_staff(wa_id, "asked for a person")
        reply = "I've passed you to the Knektpay team. Someone will reply here during support hours (Mon to Fri, 9:00 to 17:00 GMT)."
    else:
        reply = ask_ai(wa_id, name) or FALLBACK
    save_message(wa_id, "assistant", reply)
    send_whatsapp(wa_id, reply)


def handle_webhook(payload):
    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value", {})
            names = {c.get("wa_id"): c.get("profile", {}).get("name") for c in value.get("contacts", [])}
            for msg in value.get("messages", []):
                if not first_time_seen(msg.get("id", "")):
                    continue
                sender = msg.get("from", "")
                if msg.get("type") == "text":
                    text = msg["text"].get("body", "")
                elif msg.get("type") == "button":
                    text = msg["button"].get("text", "")
                elif msg.get("type") == "interactive":
                    inter = msg["interactive"]
                    text = (inter.get("button_reply") or inter.get("list_reply") or {}).get("title", "")
                else:
                    send_whatsapp(sender, "Thanks! I can only read text messages. Please type your question.")
                    continue
                try:
                    handle_text(sender, names.get(sender), text)
                except Exception as err:
                    log(f"error handling message from {sender}: {err!r}")


# ---------------------------------------------------------------- webhook server
class Handler(BaseHTTPRequestHandler):
    server_version = "KnektpayBot"

    def log_message(self, fmt, *args):
        pass

    def _reply(self, code, body=b"", ctype="text/plain"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        if url.path == "/health":
            return self._reply(200, b"ok")
        if url.path == "/webhook":
            q = urllib.parse.parse_qs(url.query)
            if (q.get("hub.mode") == ["subscribe"] and CFG["verify_token"]
                    and hmac.compare_digest(q.get("hub.verify_token", [""])[0], CFG["verify_token"])):
                return self._reply(200, q.get("hub.challenge", [""])[0].encode())
            return self._reply(403, b"forbidden")
        self._reply(404, b"not found")

    def do_POST(self):
        if urllib.parse.urlparse(self.path).path != "/webhook":
            return self._reply(404, b"not found")
        length = int(self.headers.get("Content-Length") or 0)
        if length > 1_000_000:
            return self._reply(413, b"too large")
        raw = self.rfile.read(length)
        if not CFG["app_secret"]:
            log("rejected webhook: WA_APP_SECRET is not set")
            return self._reply(403, b"not configured")
        expected = "sha256=" + hmac.new(CFG["app_secret"].encode(), raw, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(self.headers.get("X-Hub-Signature-256", ""), expected):
            return self._reply(403, b"bad signature")
        try:
            payload = json.loads(raw.decode())
        except ValueError:
            return self._reply(400, b"bad json")
        self._reply(200, b"ok")  # answer Meta at once; the work happens after
        threading.Thread(target=handle_webhook, args=(payload,), daemon=True).start()


def serve():
    init_db()
    log(f"Knektpay bot on {CFG['bind']}:{CFG['port']} dry_run={CFG['dry_run']} "
        f"ai={'on' if CFG['openai_key'] else 'off'} status_lookup={'on' if CFG['bot_key'] else 'off'} "
        f"admins={len(CFG['admins'])}")
    ThreadingHTTPServer((CFG["bind"], CFG["port"]), Handler).serve_forever()


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "serve":
        serve()
    elif len(sys.argv) >= 4 and sys.argv[1] == "chat":
        CFG["dry_run"] = True
        init_db()
        handle_text(sys.argv[2], "Test student", " ".join(sys.argv[3:]))
    else:
        print(__doc__)
        sys.exit(1)
