<?php
/**
 * Passes Knektpay's Hubtel payment checks on from this server, whose outgoing IP Hubtel has approved.
 * It forwards only the Transaction Status Check, only for one account, and only with the shared secret.
 * Settings live outside the web folder: see config.example.php.
 */
header('Content-Type: application/json');
header('Cache-Control: no-store');

function finish(int $status, string $message): void {
    http_response_code($status);
    echo json_encode(['relay' => true, 'message' => $message]);
    exit;
}

$configFile = getenv('KNEKTPAY_RELAY_CONFIG') ?: dirname(__DIR__) . '/knektpay-relay-config.php';
$config = is_file($configFile) ? require $configFile : null;
$secret = is_array($config) ? (string) ($config['secret'] ?? '') : '';
$account = is_array($config) ? (string) ($config['account'] ?? '') : '';
if (strlen($secret) < 32 || !preg_match('/^\d+$/D', $account)) finish(503, 'Relay is not set up yet');

if (!hash_equals($secret, (string) ($_SERVER['HTTP_X_RELAY_SECRET'] ?? ''))) finish(401, 'Not allowed');
if ($_SERVER['REQUEST_METHOD'] !== 'GET') finish(405, 'Only GET is allowed');

$reference = $_GET['clientReference'] ?? '';
if (!is_string($reference) || !preg_match('/^[A-Za-z0-9-]{1,32}$/D', $reference)) finish(400, 'Bad reference');

// Sent under its own name because some hosts remove the standard Authorization header
$auth = (string) ($_SERVER['HTTP_X_HUBTEL_AUTHORIZATION'] ?? '');
if (!preg_match('#^Basic [A-Za-z0-9+/=]+$#D', $auth)) finish(400, 'Missing Hubtel login');

$base = rtrim((string) ($config['hubtel_url'] ?? 'https://api-txnstatus.hubtel.com'), '/');
$curl = curl_init("$base/transactions/$account/status?clientReference=" . rawurlencode($reference));
curl_setopt_array($curl, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
    CURLOPT_CONNECTTIMEOUT => 8,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => ["Authorization: $auth", 'Accept: application/json'],
]);
$body = curl_exec($curl);
$status = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
if ($body === false || $status === 0) finish(504, 'Hubtel did not answer');

http_response_code($status);
echo $body;
