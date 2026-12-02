import base64
import hashlib
import hmac
import json
import os
import re
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qsl, quote
from urllib.request import Request, urlopen

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


MAX_BODY_BYTES = 24_576
MAX_PROFILE_BYTES = 16_000
MAX_AUTH_AGE_SECONDS = 86_400
DEFAULT_ORIGINS = {"https://rfof-network.github.io", "http://localhost:5173"}
FORBIDDEN_KEY = re.compile(
    r"(password|private.?key|mnemonic|seed.?phrase|recovery|"
    r"(access|refresh|bot|api|github|telegram).?token|client.?secret|service.?role)",
    re.IGNORECASE,
)


class ApiError(Exception):
    def __init__(self, status, code):
        super().__init__(code)
        self.status = status
        self.code = code


def allowed_origins():
    configured = os.environ.get("PROFILE_ALLOWED_ORIGINS", "")
    if not configured.strip():
        return DEFAULT_ORIGINS
    return {origin.strip().rstrip("/") for origin in configured.split(",") if origin.strip()}


def verify_telegram_init_data(init_data, bot_token, now=None):
    if not bot_token or not isinstance(init_data, str) or not init_data or len(init_data) > 4096:
        raise ApiError(401, "telegram_login_required")

    try:
        pairs = parse_qsl(init_data, keep_blank_values=True, strict_parsing=True)
    except ValueError:
        raise ApiError(401, "telegram_login_invalid") from None
    if len({key for key, _value in pairs}) != len(pairs):
        raise ApiError(401, "telegram_login_invalid")
    fields = dict(pairs)
    supplied_hash = fields.pop("hash", "")
    fields.pop("signature", None)
    if not re.fullmatch(r"[a-f0-9]{64}", supplied_hash):
        raise ApiError(401, "telegram_login_required")

    data_check = "\n".join(f"{key}={value}" for key, value in sorted(fields.items()))
    secret_key = hmac.new(bot_token.encode("utf-8"), b"WebAppData", hashlib.sha256).digest()
    expected_hash = hmac.new(secret_key, data_check.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_hash, supplied_hash):
        raise ApiError(401, "telegram_login_invalid")

    try:
        auth_date = int(fields["auth_date"])
        user = json.loads(fields["user"])
        if not isinstance(user.get("id"), int) or isinstance(user["id"], bool):
            raise ValueError
        user_id = user["id"]
    except (KeyError, TypeError, ValueError, json.JSONDecodeError):
        raise ApiError(401, "telegram_login_invalid") from None

    current_time = int(time.time() if now is None else now)
    if auth_date > current_time + 60 or current_time - auth_date > MAX_AUTH_AGE_SECONDS:
        raise ApiError(401, "telegram_login_expired")
    if user_id <= 0:
        raise ApiError(401, "telegram_login_invalid")
    return str(user_id)


def validate_profile(profile):
    if not isinstance(profile, dict):
        raise ApiError(400, "profile_must_be_object")

    def inspect(value, depth=0):
        if depth > 8:
            raise ApiError(400, "profile_too_deep")
        if isinstance(value, dict):
            for key, nested in value.items():
                if not isinstance(key, str) or FORBIDDEN_KEY.search(key):
                    raise ApiError(400, "profile_contains_sensitive_field")
                inspect(nested, depth + 1)
        elif isinstance(value, list):
            for nested in value:
                inspect(nested, depth + 1)
        elif value is not None and not isinstance(value, (str, int, float, bool)):
            raise ApiError(400, "profile_contains_invalid_value")

    inspect(profile)
    try:
        encoded = json.dumps(profile, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    except (TypeError, ValueError):
        raise ApiError(400, "profile_contains_invalid_value") from None
    if len(encoded) > MAX_PROFILE_BYTES:
        raise ApiError(413, "profile_too_large")
    return profile


def encryption_key():
    encoded = os.environ.get("PROFILE_ENCRYPTION_KEY_B64", "")
    try:
        key = base64.b64decode(encoded, validate=True)
    except ValueError:
        key = b""
    if len(key) != 32:
        raise ApiError(503, "profile_encryption_not_configured")
    return key


def encrypt_profile(user_id, profile, updated_at):
    key = encryption_key()
    plaintext = json.dumps(
        {"updatedAt": updated_at, "profile": validate_profile(profile)},
        ensure_ascii=False,
        separators=(",", ":"),
        allow_nan=False,
    ).encode("utf-8")
    nonce = os.urandom(12)
    aad = f"TON-Coin-profile-v1:{user_id}".encode("utf-8")
    ciphertext = AESGCM(key).encrypt(nonce, plaintext, aad)
    return {
        "schemaVersion": 1,
        "encrypted": "AES-256-GCM",
        "userId": user_id,
        "nonce": base64.b64encode(nonce).decode("ascii"),
        "ciphertext": base64.b64encode(ciphertext).decode("ascii"),
    }


def decrypt_profile(user_id, envelope):
    if (
        not isinstance(envelope, dict)
        or envelope.get("schemaVersion") != 1
        or envelope.get("encrypted") != "AES-256-GCM"
        or envelope.get("userId") != user_id
    ):
        raise ApiError(502, "global_profile_data_invalid")
    try:
        nonce = base64.b64decode(envelope["nonce"], validate=True)
        ciphertext = base64.b64decode(envelope["ciphertext"], validate=True)
        if len(nonce) != 12:
            raise ValueError
        aad = f"TON-Coin-profile-v1:{user_id}".encode("utf-8")
        payload = json.loads(AESGCM(encryption_key()).decrypt(nonce, ciphertext, aad))
        if not isinstance(payload, dict) or not isinstance(payload.get("profile"), dict):
            raise ValueError
        return validate_profile(payload["profile"]), payload.get("updatedAt")
    except (KeyError, TypeError, ValueError, UnicodeDecodeError, json.JSONDecodeError, InvalidTag):
        raise ApiError(502, "global_profile_data_invalid") from None


def github_request(method, path, body=None):
    token = os.environ.get("PROFILE_GITHUB_TOKEN", "").strip()
    repo = os.environ.get("PROFILE_GITHUB_REPO", "").strip()
    if not token or not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
        raise ApiError(503, "global_profile_storage_not_configured")

    encoded_repo = "/".join(quote(part, safe="") for part in repo.split("/"))
    encoded_path = "/".join(quote(part, safe="") for part in path.split("/"))
    api_path = f"https://api.github.com/repos/{encoded_repo}/contents/{encoded_path}"
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "TON-Coin-InterBOxSpiderWeb-Profile",
    }
    data = json.dumps(body, separators=(",", ":")).encode("utf-8") if body is not None else None
    request = Request(api_path, data=data, headers=headers, method=method)
    try:
        with urlopen(request, timeout=10) as response:
            content = response.read(100_000)
            return response.status, json.loads(content) if content else None
    except HTTPError as error:
        if error.code == 404:
            repository_request = Request(
                f"https://api.github.com/repos/{encoded_repo}",
                headers=headers,
                method="GET",
            )
            try:
                with urlopen(repository_request, timeout=10) as response:
                    response.read(100_000)
                return 404, None
            except (HTTPError, URLError, TimeoutError):
                raise ApiError(503, "global_profile_storage_unavailable") from None
        if error.code in (409, 422):
            raise ApiError(409, "global_profile_conflict") from None
        if error.code in (401, 403):
            raise ApiError(503, "global_profile_storage_unavailable") from None
        raise ApiError(502, "global_profile_storage_failed") from None
    except (URLError, TimeoutError, json.JSONDecodeError):
        raise ApiError(502, "global_profile_storage_unavailable") from None


def profile_path(user_id):
    template = os.environ.get("PROFILE_GITHUB_PATH_TEMPLATE", "profiles/{user_id}.json")
    if template.count("{user_id}") != 1:
        raise ApiError(503, "global_profile_storage_not_configured")
    path = template.replace("{user_id}", user_id)
    if path.startswith("/") or any(part in ("", ".", "..") for part in path.split("/")):
        raise ApiError(503, "global_profile_storage_not_configured")
    return path


def load_profile(user_id):
    status, content = github_request("GET", profile_path(user_id))
    repository = os.environ["PROFILE_GITHUB_REPO"]
    path = profile_path(user_id)
    if status == 404:
        return {"profile": {}, "updatedAt": None, "storage": "github", "repository": repository, "path": path}
    try:
        raw_content = content["content"].replace("\n", "").replace("\r", "")
        stored = json.loads(base64.b64decode(raw_content, validate=True).decode("utf-8"))
    except (KeyError, TypeError, ValueError, UnicodeDecodeError, json.JSONDecodeError):
        raise ApiError(502, "global_profile_data_invalid") from None
    stored_profile, updated_at = decrypt_profile(user_id, stored)
    return {
        "profile": stored_profile,
        "updatedAt": updated_at,
        "storage": "github",
        "repository": repository,
        "path": path,
    }


def save_profile(user_id, profile):
    profile = validate_profile(profile)
    path = profile_path(user_id)
    status, current = github_request("GET", path)
    timestamp = datetime.now(timezone.utc).isoformat()
    stored = encrypt_profile(user_id, profile, timestamp)
    content = json.dumps(stored, ensure_ascii=False, indent=2).encode("utf-8")
    request_body = {
        "message": "Update encrypted TON-Coin profile",
        "content": base64.b64encode(content).decode("ascii"),
        "branch": os.environ.get("PROFILE_GITHUB_BRANCH", "main"),
    }
    if status == 200:
        request_body["sha"] = current.get("sha")
    github_request("PUT", path, request_body)
    return {
        "profile": profile,
        "updatedAt": timestamp,
        "storage": "github",
        "repository": os.environ["PROFILE_GITHUB_REPO"],
        "path": path,
    }


def handle_api(method, origin, body):
    if method == "OPTIONS":
        return 204, None
    if method != "POST":
        raise ApiError(405, "method_not_allowed")
    if origin and origin.rstrip("/") not in allowed_origins():
        raise ApiError(403, "origin_not_allowed")
    if not isinstance(body, dict):
        raise ApiError(400, "bad_json")

    user_id = verify_telegram_init_data(
        body.get("initData"),
        os.environ.get("TELEGRAM_BOT_TOKEN", ""),
    )
    action = body.get("action")
    if action == "read":
        return 200, {"ok": True, **load_profile(user_id)}
    if action == "save":
        if "profile" not in body:
            raise ApiError(400, "profile_required")
        return 200, {"ok": True, **save_profile(user_id, body["profile"])}
    raise ApiError(400, "unknown_action")


class handler(BaseHTTPRequestHandler):
    def _headers(self):
        origin = self.headers.get("Origin", "").rstrip("/")
        if origin and origin in allowed_origins():
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "content-type")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")

    def _respond(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else b""
        self.send_response(status)
        self._headers()
        if payload is not None:
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if data:
            self.wfile.write(data)

    def do_OPTIONS(self):
        self._respond(204, None)

    def do_GET(self):
        self._respond(405, {"ok": False, "error": "method_not_allowed"})

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_BODY_BYTES:
                raise ApiError(413, "request_too_large")
            body = json.loads(self.rfile.read(length))
            status, result = handle_api("POST", self.headers.get("Origin", ""), body)
            self._respond(status, result)
        except (ValueError, json.JSONDecodeError):
            self._respond(400, {"ok": False, "error": "bad_json"})
        except ApiError as error:
            self._respond(error.status, {"ok": False, "error": error.code})
        except Exception:
            self._respond(500, {"ok": False, "error": "internal_error"})

    def log_message(self, _format, *_args):
        return
