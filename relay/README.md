# Hubtel payment-check relay

Hubtel answers payment status checks only from IP addresses it has approved. This one PHP file runs on hosting with a stable outgoing IP and passes those checks on. It handles no payments and stores nothing.

1. Upload `index.php` to the web folder of `relay.knektpay.com` (HTTPS only).
2. Copy `config.example.php` to `knektpay-relay-config.php` **one level above** that web folder, and fill in the secret and account number.
3. In Railway, set `HUBTEL_RELAY_URL` and `HUBTEL_RELAY_SECRET` (the same secret).
4. Ask Hubtel to approve the server's **outgoing** IPv4 address, which can differ from the one cPanel shows.

Without the two Railway variables, the backend asks Hubtel directly. Never commit the real config file.
