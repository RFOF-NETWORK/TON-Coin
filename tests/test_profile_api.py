import hashlib
import hmac
import io
import json
import os
import time
import base64
from urllib.error import HTTPError
import unittest
from unittest.mock import patch
from urllib.parse import urlencode

from api import profile


def signed_init_data(bot_token, user_id=42, auth_date=None):
    if auth_date is None:
        auth_date = int(time.time())
    fields = {
        "auth_date": str(auth_date),
        "user": json.dumps({"id": user_id, "first_name": "Test"}),
    }
    data_check = "\n".join(f"{key}={value}" for key, value in sorted(fields.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret, data_check.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


class TelegramAuthenticationTests(unittest.TestCase):
    def test_accepts_independent_tgram_hmac_fixture_with_signature(self):
        data = urlencode({
            "auth_date": "1700000000",
            "signature": "example-signature",
            "user": '{"id":42}',
            "hash": "d4c5ec24e4f47e8fee61c2966b1223945ac08bb509c68b145499f872e01c248d",
        })
        self.assertEqual(profile.verify_telegram_init_data(data, "123456:example-test-token", now=1_700_000_010), "42")
        with self.assertRaisesRegex(profile.ApiError, "telegram_login_invalid"):
            profile.verify_telegram_init_data(data.replace("example-signature", "changed-signature"), "123456:example-test-token", now=1_700_000_010)

    def test_accepts_valid_signed_fresh_telegram_data(self):
        token = "test-bot-token"
        auth_date = 1_700_000_000
        result = profile.verify_telegram_init_data(
            signed_init_data(token, auth_date=auth_date), token, now=auth_date + 10
        )
        self.assertEqual(result, "42")

    def test_rejects_tampered_or_expired_data(self):
        token = "test-bot-token"
        auth_date = 1_700_000_000
        data = signed_init_data(token, auth_date=auth_date).replace("first_name", "username")
        with self.assertRaisesRegex(profile.ApiError, "telegram_login_invalid"):
            profile.verify_telegram_init_data(data, token, now=auth_date + 10)

        with self.assertRaisesRegex(profile.ApiError, "telegram_login_expired"):
            profile.verify_telegram_init_data(
                signed_init_data(token, auth_date=auth_date),
                token,
                now=auth_date + 86_401,
            )

    def test_rejects_missing_signing_secret(self):
        with self.assertRaisesRegex(profile.ApiError, "telegram_login_required"):
            profile.verify_telegram_init_data("auth_date=1", "", now=2)

    def test_rejects_duplicate_signed_fields(self):
        token = "test-bot-token"
        data = signed_init_data(token)
        with self.assertRaisesRegex(profile.ApiError, "telegram_login_invalid"):
            profile.verify_telegram_init_data(f"{data}&auth_date=1", token)


class ProfileValidationTests(unittest.TestCase):
    def test_rejects_credentials_and_oversized_profiles(self):
        with self.assertRaisesRegex(profile.ApiError, "sensitive"):
            profile.validate_profile({"settings": {"privateKey": "never"}})
        with self.assertRaisesRegex(profile.ApiError, "too_large"):
            profile.validate_profile({"note": "x" * profile.MAX_PROFILE_BYTES})

    def test_requires_json_object_and_bounded_nesting(self):
        with self.assertRaisesRegex(profile.ApiError, "must_be_object"):
            profile.validate_profile([])
        nested = {}
        current = nested
        for _ in range(10):
            current["next"] = {}
            current = current["next"]
        with self.assertRaisesRegex(profile.ApiError, "too_deep"):
            profile.validate_profile(nested)


class ProfileApiTests(unittest.TestCase):
    def setUp(self):
        self.bot_token = "test-bot-token"
        self.environ = patch.dict(
            os.environ,
            {
                "TELEGRAM_BOT_TOKEN": self.bot_token,
                "PROFILE_GITHUB_TOKEN": "test-github-token",
                "PROFILE_GITHUB_REPO": "owner/private-profiles",
                "PROFILE_GITHUB_BRANCH": "main",
                "PROFILE_ENCRYPTION_KEY_B64": base64.b64encode(b"k" * 32).decode(),
            },
            clear=False,
        )
        self.environ.start()
        self.addCleanup(self.environ.stop)
        self.init_data = signed_init_data(self.bot_token)

    def test_allows_only_configured_origins(self):
        with self.assertRaisesRegex(profile.ApiError, "origin_not_allowed"):
            profile.handle_api(
                "POST",
                "https://attacker.example",
                {"action": "read", "initData": self.init_data},
            )

    def test_reads_per_user_remote_json_and_does_not_fall_back_locally(self):
        with patch("api.profile.github_request", return_value=(404, None)) as request:
            status, result = profile.handle_api(
                "POST",
                "https://rfof-network.github.io",
                {"action": "read", "initData": self.init_data},
            )
        self.assertEqual(status, 200)
        self.assertEqual(result["profile"], {})
        self.assertEqual(result["path"], "profiles/42.json")
        request.assert_called_once_with("GET", "profiles/42.json")

    def test_encrypts_remote_json_with_authenticated_user_binding(self):
        profile_data = {"preferences": {"network": "testnet"}}
        encrypted = profile.encrypt_profile("42", profile_data, "2026-01-01T00:00:00Z")
        second = profile.encrypt_profile("42", profile_data, "2026-01-01T00:00:00Z")
        self.assertNotIn("testnet", json.dumps(encrypted))
        self.assertNotEqual(encrypted["nonce"], second["nonce"])
        recovered, updated_at = profile.decrypt_profile("42", encrypted)
        self.assertEqual(recovered, profile_data)
        self.assertEqual(updated_at, "2026-01-01T00:00:00Z")
        with self.assertRaisesRegex(profile.ApiError, "global_profile_data_invalid"):
            profile.decrypt_profile("43", encrypted)

    def test_fails_closed_when_aes_key_is_missing_or_invalid(self):
        with patch.dict(os.environ, {"PROFILE_ENCRYPTION_KEY_B64": "not-a-key"}):
            with self.assertRaisesRegex(profile.ApiError, "profile_encryption_not_configured"):
                profile.encrypt_profile("42", {}, "now")

    def test_persists_only_after_authenticated_github_write(self):
        with patch("api.profile.github_request", side_effect=[(404, None), (201, {})]) as request:
            status, result = profile.handle_api(
                "POST",
                "https://rfof-network.github.io",
                {
                    "action": "save",
                    "initData": self.init_data,
                    "profile": {"settings": {"network": "testnet"}},
                },
            )
        self.assertEqual(status, 200)
        self.assertEqual(result["storage"], "github")
        self.assertEqual(result["profile"]["settings"]["network"], "testnet")
        self.assertEqual(request.call_args_list[0].args, ("GET", "profiles/42.json"))
        self.assertEqual(request.call_args_list[1].args[:2], ("PUT", "profiles/42.json"))

    def test_rejects_sensitive_profile_fields_without_remote_write(self):
        with patch("api.profile.github_request") as request:
            with self.assertRaisesRegex(profile.ApiError, "sensitive"):
                profile.handle_api(
                    "POST",
                    "https://rfof-network.github.io",
                    {
                        "action": "save",
                        "initData": self.init_data,
                        "profile": {"accessToken": "secret"},
                    },
                )
        request.assert_not_called()

    def test_does_not_treat_an_inaccessible_private_repo_as_an_empty_profile(self):
        inaccessible = HTTPError("https://api.github.com/repos/owner/private-profiles", 404, "Not Found", {}, None)
        with patch("api.profile.urlopen", side_effect=[inaccessible, inaccessible]):
            with self.assertRaisesRegex(profile.ApiError, "global_profile_storage_unavailable"):
                profile.github_request("GET", "profiles/42.json")

    def test_sends_server_github_token_only_as_bearer_auth_to_api(self):
        response = io.BytesIO(b'{"sha":"abc"}')
        response.status = 200
        with patch("api.profile.urlopen", return_value=response) as urlopen:
            profile.github_request("GET", "profiles/42.json")
        request = urlopen.call_args.args[0]
        self.assertEqual(request.get_header("Authorization"), "Bearer test-github-token")
        self.assertEqual(request.full_url, "https://api.github.com/repos/owner/private-profiles/contents/profiles/42.json")


if __name__ == "__main__":
    unittest.main()
