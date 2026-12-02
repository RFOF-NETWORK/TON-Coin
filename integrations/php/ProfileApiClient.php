<?php

declare(strict_types=1);

final class ProfileApiClient
{
    private string $endpoint;

    public function __construct(string $endpoint)
    {
        $parts = parse_url($endpoint);
        if (
            $parts === false ||
            ($parts['scheme'] ?? '') !== 'https' ||
            !isset($parts['host']) ||
            isset($parts['user']) ||
            isset($parts['pass']) ||
            isset($parts['query']) ||
            isset($parts['fragment'])
        ) {
            throw new InvalidArgumentException('Profile endpoint must be a clean HTTPS URL.');
        }
        $this->endpoint = $endpoint;
    }

    public function read(string $telegramInitData): array
    {
        return $this->request('read', $telegramInitData);
    }

    public function save(string $telegramInitData, array $profile, ?string $revision = null): array
    {
        return $this->request('save', $telegramInitData, $profile, $revision);
    }

    private function request(string $action, string $telegramInitData, ?array $profile = null, ?string $revision = null): array
    {
        if ($telegramInitData === '' || strlen($telegramInitData) > 4096) {
            throw new InvalidArgumentException('A Telegram Mini App initData value is required.');
        }
        if (!extension_loaded('curl')) {
            throw new RuntimeException('The PHP cURL extension is required.');
        }

        $payload = ['action' => $action, 'initData' => $telegramInitData];
        if ($profile !== null) {
            $payload['profile'] = $profile;
        }
        if ($revision !== null) {
            $payload['revision'] = $revision;
        }
        $body = json_encode($payload, JSON_THROW_ON_ERROR);
        $handle = curl_init($this->endpoint);
        if ($handle === false) {
            throw new RuntimeException('Could not initialize the HTTPS request.');
        }

        curl_setopt_array($handle, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 190,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
        ]);
        $response = curl_exec($handle);
        $status = (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
        $error = curl_error($handle);
        curl_close($handle);

        if (!is_string($response)) {
            throw new RuntimeException('Profile API request failed: ' . $error);
        }
        $decoded = json_decode($response, true);
        if ($status < 200 || $status >= 300 || !is_array($decoded) || ($decoded['ok'] ?? false) !== true) {
            $code = is_array($decoded) ? (string) ($decoded['error'] ?? 'invalid_response') : 'invalid_response';
            throw new RuntimeException('Profile API rejected the request: ' . $code);
        }
        return $decoded;
    }
}
