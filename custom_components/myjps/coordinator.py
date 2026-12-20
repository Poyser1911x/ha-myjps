"""DataUpdateCoordinator for MyJPS."""

from __future__ import annotations

from datetime import date, datetime, timedelta
import logging
from typing import Any
from zoneinfo import ZoneInfo

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import MyJPSAuthError, MyJPSClient, MyJPSError
from .const import (
    CONF_ACCESS_TOKEN,
    CONF_ENABLE_OUTAGES,
    CONF_REFRESH_TOKEN,
    CONF_SCAN_INTERVAL,
    CONF_TOKEN_EXPIRES_AT,
    CONF_USER_ID,
    DEFAULT_SCAN_INTERVAL_MINUTES,
    DOMAIN,
)

_LOGGER = logging.getLogger(__name__)
JAMAICA_TZ = ZoneInfo("America/Jamaica")


def _format_duration(req_str: str | None, comp_str: str | None) -> str | None:
    if not req_str or not comp_str:
        return None
    try:
        req_dt = datetime.fromisoformat(req_str.replace("Z", "+00:00"))
        comp_dt = datetime.fromisoformat(comp_str.replace("Z", "+00:00"))
        secs = max(0, int((comp_dt - req_dt).total_seconds()))
    except ValueError:
        return None
    if secs < 60:
        return f"{secs}s"
    mins, rem = divmod(secs, 60)
    if mins < 60:
        return f"{mins}m {rem}s"
    hrs, rem_m = divmod(mins, 60)
    return f"{hrs}h {rem_m}m"


def _compact_status_history(requests: list[dict[str, Any]]) -> list[dict[str, Any]]:
    history: list[dict[str, Any]] = []
    for req in requests[:12]:
        res = req.get("requestResult") or {}
        req_date = req.get("requestDate")
        comp_date = res.get("completionDate")
        history.append(
            {
                "request_id": req.get("requestId"),
                "request_date": req_date,
                "completion_date": comp_date,
                "meter_number": req.get("meterNumber"),
                "status": res.get("serviceStatus") or req.get("requestStatus"),
                "duration": _format_duration(req_date, comp_date),
            }
        )
    return history


def _extract_account_number(account: dict[str, Any]) -> str | None:
    for key in ("accountNumber", "accountNo", "account_number"):
        val = account.get(key)
        if val:
            return str(val)
    return None


class MyJPSCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Coordinates periodic polling of MyJPS accounts, usage, status, and outages."""

    def __init__(
        self,
        hass: HomeAssistant,
        client: MyJPSClient,
        entry: ConfigEntry,
    ) -> None:
        self.client = client
        self.entry = entry
        minutes = int(
            entry.options.get(
                CONF_SCAN_INTERVAL,
                entry.data.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL_MINUTES),
            )
        )
        super().__init__(
            hass,
            _LOGGER,
            name=DOMAIN,
            update_interval=timedelta(minutes=minutes),
        )

    def _persist_tokens(self) -> None:
        """Persist rotated tokens back into the config entry."""
        updated = {
            **self.entry.data,
            CONF_ACCESS_TOKEN: self.client.access_token,
            CONF_REFRESH_TOKEN: self.client.refresh_token,
            CONF_USER_ID: self.client.user_id,
            CONF_TOKEN_EXPIRES_AT: self.client.token_expires_at,
        }
        if updated != self.entry.data:
            self.hass.config_entries.async_update_entry(self.entry, data=updated)

    async def _async_update_data(self) -> dict[str, Any]:
        """Fetch latest data for all registered accounts and optional public outages."""
        try:
            raw_accounts = await self.client.async_get_accounts()

            today = datetime.now(JAMAICA_TZ).date()
            yesterday = today - timedelta(days=1)
            accounts_data: dict[str, dict[str, Any]] = {}

            for acct in raw_accounts:
                acct_num = _extract_account_number(acct)
                if not acct_num:
                    continue

                daily: list[dict[str, Any]] = []
                try:
                    daily = await self.client.async_get_usage_history(
                        acct_num, today - timedelta(days=7), today, interval_type="Daily"
                    )
                except Exception as exc:  # pylint: disable=broad-except
                    _LOGGER.warning("Failed to fetch daily usage for %s: %s", acct_num, exc)

                hourly: list[dict[str, Any]] = []
                try:
                    hourly = await self.client.async_get_usage_history(
                        acct_num, yesterday, today, interval_type="Hourly"
                    )
                except Exception as exc:  # pylint: disable=broad-except
                    _LOGGER.warning("Failed to fetch hourly usage for %s: %s", acct_num, exc)

                status_requests: list[dict[str, Any]] = []
                try:
                    status_requests = await self.client.async_get_meter_status_requests(
                        acct_num
                    )
                except Exception as exc:  # pylint: disable=broad-except
                    _LOGGER.warning("Failed to fetch meter checks for %s: %s", acct_num, exc)

                current_meter_check: dict[str, Any] = {}
                try:
                    current_meter_check = (
                        await self.client.async_get_current_meter_check_status(acct_num)
                    )
                except Exception as exc:  # pylint: disable=broad-except
                    _LOGGER.warning(
                        "Failed to fetch current meter check status for %s: %s",
                        acct_num,
                        exc,
                    )

                current_usage: dict[str, Any] = {}
                try:
                    current_usage = await self.client.async_get_current_usage(acct_num)
                except Exception as exc:  # pylint: disable=broad-except
                    _LOGGER.warning("Failed to fetch current usage for %s: %s", acct_num, exc)

                bill_locations: list[dict[str, Any]] = []
                try:
                    bill_locations = await self.client.async_get_bill_locations(
                        acct_num, today - timedelta(days=365)
                    )
                except Exception as exc:  # pylint: disable=broad-except
                    _LOGGER.warning("Failed to fetch bill locations for %s: %s", acct_num, exc)

                monthly_usage = sorted(
                    acct.get("usageDetail") or [],
                    key=lambda x: x.get("intervalStartTime", ""),
                )

                latest_daily = daily[-1] if daily else None
                latest_hourly = hourly[-1] if hourly else None
                latest_status = status_requests[0] if status_requests else None
                status_history = _compact_status_history(status_requests)

                meter_number = (
                    (latest_daily or {}).get("meterNumber")
                    or (latest_hourly or {}).get("meterNumber")
                    or (latest_status or {}).get("meterNumber")
                    or acct.get("meterNumber")
                    or "unknown"
                )

                accounts_data[acct_num] = {
                    "account_number": acct_num,
                    "meter_number": str(meter_number),
                    "service_status": acct.get("serviceStatus"),
                    "is_in_outage": bool(acct.get("isInOutage")),
                    "outage_number": acct.get("outageNumber"),
                    "service_address": acct.get("serviceAddress"),
                    "parish": acct.get("parish"),
                    "account_type": acct.get("accountType"),
                    "revenue_class": acct.get("revenueClass"),
                    "is_ami_meter": acct.get("isAmiMeter"),
                    "postpaid_info": acct.get("postpaidInfo") or {},
                    "current_usage": current_usage,
                    "bill_locations": bill_locations,
                    "monthly_usage": monthly_usage,
                    "latest_daily": latest_daily,
                    "latest_hourly": latest_hourly,
                    "daily_history": daily,
                    "hourly_history": hourly,
                    "latest_status": latest_status,
                    "status_history": status_history,
                    "current_meter_check": current_meter_check,
                }

            notifications: dict[str, Any] = {}
            try:
                notifications = await self.client.async_get_notifications()
            except Exception as exc:  # pylint: disable=broad-except
                _LOGGER.warning("Failed to fetch JPS notifications: %s", exc)

            outages: list[dict[str, Any]] = []
            if self.entry.options.get(
                CONF_ENABLE_OUTAGES,
                self.entry.data.get(CONF_ENABLE_OUTAGES, True),
            ):
                try:
                    outages = await self.client.async_get_public_outages()
                except Exception as exc:  # pylint: disable=broad-except
                    _LOGGER.warning("Failed to fetch public JPS outages: %s", exc)

            return {
                "accounts": accounts_data,
                "outages": outages,
                "notifications": notifications,
            }

        except MyJPSAuthError as exc:
            raise ConfigEntryAuthFailed(str(exc)) from exc
        except MyJPSError as exc:
            raise UpdateFailed(str(exc)) from exc
        except Exception as exc:  # pylint: disable=broad-except
            raise UpdateFailed(f"Error communicating with MyJPS: {exc}") from exc
        finally:
            self._persist_tokens()
