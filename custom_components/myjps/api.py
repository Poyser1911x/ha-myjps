"""Async API client for MyJPS (uapi.myjps.net)."""

from __future__ import annotations

import base64
from datetime import date, datetime, timedelta, timezone
import hashlib
import logging
from typing import Any

import aiohttp
from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

from .const import BASE_URL, PUBLIC_OUTAGE_URL, USER_AGENT

_LOGGER = logging.getLogger(__name__)


DEFAULT_TIMEOUT = aiohttp.ClientTimeout(total=20)


class MyJPSError(Exception):
    """Base exception for MyJPS API errors."""


class MyJPSAuthError(MyJPSError):
    """Authentication or token refresh error."""


def encrypt_password(password: str, encryption_key: str, encryption_iv: str) -> str:
    """Encrypt plaintext password using MyJPS AES-256-CBC (PKCS7) scheme."""
    key_bytes = (
        hashlib.sha256(encryption_key.encode("utf-8"))
        .hexdigest()[:32]
        .encode("utf-8")
    )
    iv_bytes = encryption_iv.encode("utf-8")[:16].ljust(16, b"\x00")

    padder = padding.PKCS7(128).padder()
    padded = padder.update(password.encode("utf-8")) + padder.finalize()

    cipher = Cipher(algorithms.AES(key_bytes), modes.CBC(iv_bytes))
    encryptor = cipher.encryptor()
    ciphertext = encryptor.update(padded) + encryptor.finalize()
    return base64.b64encode(ciphertext).decode("utf-8")


class MyJPSClient:
    """Async client wrapping the MyJPS REST API."""

    def __init__(
        self,
        session: aiohttp.ClientSession,
        *,
        access_token: str | None = None,
        refresh_token: str | None = None,
        user_id: int | str | None = None,
        token_expires_at: float | None = None,
    ) -> None:
        self._session = session
        self.access_token = access_token
        self.refresh_token = refresh_token
        self.user_id = str(user_id) if user_id is not None else None
        self.token_expires_at = token_expires_at or 0.0

    def _auth_headers(self) -> dict[str, str]:
        headers = {"User-Agent": USER_AGENT}
        if self.access_token:
            headers["Authorization"] = f"Bearer {self.access_token}"
        return headers

    def _apply_auth_result(self, result: dict[str, Any]) -> dict[str, Any]:
        self.access_token = result.get("accessToken")
        if result.get("refreshToken"):
            self.refresh_token = result["refreshToken"]
        if result.get("userId") is not None:
            self.user_id = str(result["userId"])
        expire_in = int(result.get("expireInSeconds") or 86400)
        self.token_expires_at = (
            datetime.now(timezone.utc) + timedelta(seconds=max(expire_in - 300, 60))
        ).timestamp()
        return {
            "access_token": self.access_token,
            "refresh_token": self.refresh_token,
            "user_id": self.user_id,
            "token_expires_at": self.token_expires_at,
        }

    async def async_login(
        self,
        email: str,
        password: str,
        encryption_key: str,
        encryption_iv: str,
    ) -> dict[str, Any]:
        """Authenticate with email/password encrypted using CryptLib scheme."""
        encrypted_pw = encrypt_password(password, encryption_key, encryption_iv)
        payload = {
            "userNameOrEmailAddress": email,
            "password": encrypted_pw,
            "rememberClient": False,
        }
        headers = {
            "User-Agent": USER_AGENT,
            "Content-Type": "application/json; charset=UTF-8",
        }
        async with self._session.post(
            f"{BASE_URL}/api/TokenAuth/Authenticate",
            json=payload,
            headers=headers,
            timeout=DEFAULT_TIMEOUT,
        ) as resp:
            if resp.status in (400, 401, 403, 500):
                text = await resp.text()
                _LOGGER.warning("MyJPS login HTTP %s: %s", resp.status, text[:300])
                if resp.status in (400, 401, 403):
                    raise MyJPSAuthError(f"Invalid credentials ({resp.status})")
                raise MyJPSError(f"Login failed ({resp.status}): {text[:200]}")
            if resp.status != 200:
                text = await resp.text()
                _LOGGER.warning("MyJPS login HTTP %s: %s", resp.status, text[:300])
                raise MyJPSError(f"Login failed ({resp.status}): {text[:200]}")
            data = await resp.json()

        result = data.get("result") or {}
        if not data.get("isSuccessful") or not result.get("accessToken"):
            raise MyJPSAuthError("Login failed: missing access token")
        return self._apply_auth_result(result)

    async def async_refresh_token(self) -> dict[str, Any]:
        """Refresh the 24h access token using the 1-year refresh token."""
        if not self.refresh_token:
            raise MyJPSAuthError("No refresh token available")

        headers = {
            "User-Agent": USER_AGENT,
            "Content-Type": "application/x-www-form-urlencoded",
        }
        async with self._session.post(
            f"{BASE_URL}/api/TokenAuth/RefreshToken",
            data={"refreshToken": self.refresh_token},
            headers=headers,
            timeout=DEFAULT_TIMEOUT,
        ) as resp:
            if resp.status in (400, 401, 403):
                raise MyJPSAuthError("Refresh token expired or invalid")
            if resp.status != 200:
                text = await resp.text()
                raise MyJPSError(f"Token refresh failed ({resp.status}): {text[:200]}")
            data = await resp.json()

        result = data.get("result") or {}
        if not result.get("accessToken"):
            raise MyJPSAuthError("Refresh response missing access token")
        return self._apply_auth_result(result)

    async def _ensure_token(self) -> None:
        now = datetime.now(timezone.utc).timestamp()
        if not self.access_token or now >= self.token_expires_at:
            await self.async_refresh_token()

    async def _get(self, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        await self._ensure_token()
        url = f"{BASE_URL}{path}"
        async with self._session.get(
            url,
            params=params,
            headers=self._auth_headers(),
            timeout=DEFAULT_TIMEOUT,
        ) as resp:
            if resp.status == 401:
                await self.async_refresh_token()
                async with self._session.get(
                    url,
                    params=params,
                    headers=self._auth_headers(),
                    timeout=DEFAULT_TIMEOUT,
                ) as retry_resp:
                    if retry_resp.status == 401:
                        raise MyJPSAuthError("Unauthorized after token refresh")
                    retry_resp.raise_for_status()
                    return await retry_resp.json()
            resp.raise_for_status()
            return await resp.json()

    async def async_get_accounts(self) -> list[dict[str, Any]]:
        """Return registered accounts for the authenticated user."""
        params = {"UserId": self.user_id} if self.user_id else None
        data = await self._get(
            "/api/services/billing/Account/GetRegisteredUserAccounts", params=params
        )
        result = data.get("result")
        if isinstance(result, list):
            return result
        if isinstance(result, dict):
            for key in ("accounts", "userAccounts", "items"):
                if isinstance(result.get(key), list):
                    return result[key]
        return []

    async def async_get_usage_settings(self, account_number: str) -> dict[str, Any]:
        """Return interval settings and date bounds for an account."""
        data = await self._get(
            "/api/services/usage/Usage/GetUsageSettings",
            params={"AccountNumber": account_number, "UserId": self.user_id},
        )
        return data.get("result") or {}

    async def async_get_usage_history(
        self,
        account_number: str,
        start_date: date,
        end_date: date,
        interval_type: str = "Daily",
    ) -> list[dict[str, Any]]:
        """Fetch Daily or Hourly usage history (sorted chronologically)."""
        data = await self._get(
            "/api/services/usage/Usage/GetUsageHistory",
            params={
                "AccountNumber": account_number,
                "UserId": self.user_id,
                "IntervalType": interval_type,
                "startDate": start_date.isoformat(),
                "endDate": end_date.isoformat(),
            },
        )
        items = (data.get("result") or {}).get("usage") or []
        return sorted(items, key=lambda x: x.get("readDate") or "")

    async def async_get_meter_status_requests(
        self, account_number: str
    ) -> list[dict[str, Any]]:
        """Return meter status check history for an account."""
        data = await self._get(
            "/api/services/usage/Meter/GetMeterStatusRequests",
            params={"AccountNumber": account_number, "UserId": self.user_id},
        )
        return (data.get("result") or {}).get("meterStatusRequests") or []

    async def async_get_current_meter_check_status(
        self, account_number: str
    ) -> dict[str, Any]:
        """Return whether a meter status check is currently in progress."""
        data = await self._get(
            "/api/services/usage/Meter/GetCurrentMeterRequestServiceStatus",
            params={"AccountNumber": account_number, "userId": self.user_id},
        )
        return data.get("result") or {}

    async def async_get_meter_status_request_details(
        self, request_id: str, request_date: str | None = None
    ) -> dict[str, Any]:
        """Return detailed results and hourly usages for a meter status check."""
        params: dict[str, Any] = {"RequestId": request_id}
        if request_date:
            params["RequestDate"] = request_date
        else:
            params["RequestDate"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
        data = await self._get(
            "/api/services/usage/Meter/GetMeterStatusRequestDetails",
            params=params,
        )
        return (data.get("result") or {}).get("meterStatusRequest") or {}

    async def async_mark_notification_read(self, notification_key: str) -> dict[str, Any]:
        """Mark a push notification as read."""
        await self._ensure_token()
        uid: int | str | None = self.user_id
        if isinstance(uid, str) and uid.isdigit():
            uid = int(uid)
        payload = {
            "notificationKey": notification_key,
            "userId": uid,
        }
        headers = {
            **self._auth_headers(),
            "Content-Type": "application/json; charset=UTF-8",
        }
        async with self._session.post(
            f"{BASE_URL}/api/services/communication/Notifications/MarkPushNotificationAsRead",
            json=payload,
            headers=headers,
            timeout=DEFAULT_TIMEOUT,
        ) as resp:
            resp.raise_for_status()
            return await resp.json()

    async def async_request_meter_check(self, account_number: str) -> dict[str, Any]:
        """Trigger an asynchronous meter service check."""
        await self._ensure_token()
        payload = {
            "AccountNumber": account_number,
            "requestDate": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "userId": self.user_id,
        }
        headers = {
            **self._auth_headers(),
            "Content-Type": "application/json; charset=UTF-8",
        }
        async with self._session.post(
            f"{BASE_URL}/api/services/usage/Meter/RequestMeterServiceCheck",
            json=payload,
            headers=headers,
            timeout=DEFAULT_TIMEOUT,
        ) as resp:
            resp.raise_for_status()
            return await resp.json()

    async def async_get_current_usage(self, account_number: str) -> dict[str, Any]:
        """Return current billing period usage, charges, projections, and budget."""
        data = await self._get(
            "/api/services/usage/Usage/GetCurrentUsage",
            params={"AccountNumber": account_number, "userId": self.user_id},
        )
        return data.get("result") or {}

    async def async_get_bill_locations(
        self, account_number: str, from_date: date
    ) -> list[dict[str, Any]]:
        """Return bill PDF/image locations for an account."""
        data = await self._get(
            "/api/services/billing/Billing/GetBillLocations",
            params={
                "AccountNumber": account_number,
                "FromDate": from_date.isoformat(),
            },
        )
        items = (data.get("result") or {}).get("billLocationInfo") or []
        return sorted(items, key=lambda x: x.get("billDate", ""))

    async def async_get_notifications(self) -> dict[str, Any]:
        """Return user notifications summary and list."""
        data = await self._get(
            "/api/services/communication/Notifications/GetUserNotifications",
            params={"UserId": self.user_id},
        )
        return data.get("result") or {}

    async def async_get_public_outages(self) -> list[dict[str, Any]]:
        """Fetch the public JPS live outage feed (no credentials required)."""
        async with self._session.get(
            PUBLIC_OUTAGE_URL,
            headers={"User-Agent": USER_AGENT},
            timeout=DEFAULT_TIMEOUT,
        ) as resp:
            resp.raise_for_status()
            data = await resp.json(content_type=None)
        return data.get("currentOutageInfo") or []
