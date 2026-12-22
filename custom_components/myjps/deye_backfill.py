"""One-time Deye Cloud OpenAPI solar history backfill helper.

Never stores credentials and never runs on a polling timer. Only invoked when
the user explicitly triggers the backfill action from Configure or services.
"""

from __future__ import annotations

import calendar
from datetime import date
import hashlib
import logging
from typing import Any

import aiohttp

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION = 1
STORAGE_KEY = "myjps_solar_backfill"


class DeyeBackfillError(Exception):
    """Raised when a Deye Cloud backfill request fails."""


def _normalize_base_url(base_url: str) -> str:
    url = (base_url or "https://eu1-developer.deyecloud.com/v1.0").strip().rstrip("/")
    if not url.endswith("/v1.0"):
        url = f"{url}/v1.0"
    return url


def _extract_solar_used(item: dict[str, Any]) -> float | None:
    """Return load energy served by solar/battery (consumptionValue - purchaseValue).

    Excludes excess PV generation still stored in the battery or exported.
    Falls back to generationValue only if consumptionValue is unavailable.
    """
    cons = item.get("consumptionValue")
    if cons is not None:
        try:
            cons_f = float(cons)
            purch_f = float(item.get("purchaseValue") or 0.0)
            return round(max(0.0, cons_f - purch_f), 3)
        except (TypeError, ValueError):
            pass
    gen = item.get("generationValue")
    if gen is not None:
        try:
            return round(max(0.0, float(gen)), 3)
        except (TypeError, ValueError):
            pass
    return None


def _iter_months(start_ym: str, end_ym: str) -> list[tuple[int, int]]:
    sy, sm = int(start_ym[:4]), int(start_ym[5:7])
    ey, em = int(end_ym[:4]), int(end_ym[5:7])
    if (ey, em) < (sy, sm):
        sy, sm, ey, em = ey, em, sy, sm
    out: list[tuple[int, int]] = []
    y, m = sy, sm
    while (y, m) <= (ey, em) and len(out) < 36:
        out.append((y, m))
        m += 1
        if m > 12:
            m = 1
            y += 1
    return out


async def async_load_backfill(hass: HomeAssistant) -> dict[str, dict[str, float]]:
    """Load persisted daily and monthly solar backfill dictionaries."""
    store = Store[dict[str, Any]](hass, STORAGE_VERSION, STORAGE_KEY)
    data = await store.async_load() or {}
    daily = data.get("daily") if isinstance(data.get("daily"), dict) else {}
    monthly = data.get("monthly") if isinstance(data.get("monthly"), dict) else {}
    return {"daily": dict(daily), "monthly": dict(monthly)}


async def async_merge_and_save_backfill(
    hass: HomeAssistant,
    daily: dict[str, float],
    monthly: dict[str, float],
) -> dict[str, dict[str, float]]:
    """Merge new backfill values into HA persistent storage and return totals."""
    store = Store[dict[str, Any]](hass, STORAGE_VERSION, STORAGE_KEY)
    existing = await async_load_backfill(hass)
    merged_daily = {**existing["daily"], **daily}
    merged_monthly = {**existing["monthly"], **monthly}
    payload = {"daily": merged_daily, "monthly": merged_monthly}
    await store.async_save(payload)
    return payload


async def async_fetch_deye_history(
    session: aiohttp.ClientSession,
    *,
    base_url: str,
    app_id: str,
    app_secret: str,
    email: str,
    password: str,
    station_id: str | None,
    start_month: str,
    end_month: str,
) -> dict[str, dict[str, float]]:
    """Fetch daily and monthly solar generation (kWh) from Deye Cloud OpenAPI."""
    root = _normalize_base_url(base_url)
    pw_sha256 = hashlib.sha256(password.encode("utf-8")).hexdigest()

    async with session.post(
        f"{root}/account/token",
        params={"appId": app_id.strip()},
        json={
            "appSecret": app_secret.strip(),
            "email": email.strip(),
            "password": pw_sha256,
        },
        timeout=aiohttp.ClientTimeout(total=20),
    ) as resp:
        body = await resp.json(content_type=None)
        if resp.status >= 400 or not body or not body.get("accessToken"):
            msg = (body or {}).get("msg") or f"HTTP {resp.status}"
            raise DeyeBackfillError(f"Deye login failed: {msg}")
        token = body["accessToken"]

    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }

    sid = (station_id or "").strip()
    if not sid:
        async with session.post(
            f"{root}/station/list",
            headers=headers,
            json={"page": 1, "size": 10},
            timeout=aiohttp.ClientTimeout(total=20),
        ) as resp:
            body = await resp.json(content_type=None)
            stations = (body or {}).get("stationList") or []
            if not stations:
                raise DeyeBackfillError("No stations found in this Deye account.")
            sid = str(stations[0].get("id"))

    try:
        sid_val: int | str = int(sid)
    except ValueError:
        sid_val = sid

    months = _iter_months(start_month, end_month)
    daily_out: dict[str, float] = {}
    monthly_out: dict[str, float] = {}

    # 1. Monthly totals per year covered (granularity=3)
    years = sorted({y for y, _ in months})
    for yr in years:
        async with session.post(
            f"{root}/station/history",
            headers=headers,
            json={
                "stationId": sid_val,
                "granularity": 3,
                "startAt": f"{yr}-01-01",
                "endAt": f"{yr}-12-31",
            },
            timeout=aiohttp.ClientTimeout(total=25),
        ) as resp:
            body = await resp.json(content_type=None)
            if resp.status >= 400:
                _LOGGER.warning("Deye monthly history %s HTTP %s", yr, resp.status)
                continue
            items = (body or {}).get("stationDataItems") or []
            for it in items:
                iy = it.get("year") or yr
                im = it.get("month")
                val = _extract_solar_used(it)
                if im and val is not None:
                    monthly_out[f"{int(iy):04d}-{int(im):02d}"] = val

    # 2. Daily totals for each requested month (granularity=2)
    today_iso = date.today().isoformat()
    for yr, mo in months:
        last_day = calendar.monthrange(yr, mo)[1]
        start_at = f"{yr:04d}-{mo:02d}-01"
        end_at = min(f"{yr:04d}-{mo:02d}-{last_day:02d}", today_iso)
        if end_at < start_at:
            continue
        async with session.post(
            f"{root}/station/history",
            headers=headers,
            json={
                "stationId": sid_val,
                "granularity": 2,
                "startAt": start_at,
                "endAt": end_at,
            },
            timeout=aiohttp.ClientTimeout(total=25),
        ) as resp:
            body = await resp.json(content_type=None)
            if resp.status >= 400:
                _LOGGER.warning("Deye daily history %s-%02d HTTP %s", yr, mo, resp.status)
                continue
            items = (body or {}).get("stationDataItems") or []
            for it in items:
                iy = it.get("year") or yr
                im = it.get("month") or mo
                iday = it.get("day")
                val = _extract_solar_used(it)
                if iday and val is not None:
                    key = f"{int(iy):04d}-{int(im):02d}-{int(iday):02d}"
                    daily_out[key] = val

    # Fallback: derive monthly totals by summing fetched daily totals if Deye
    # returned no monthly items for granularity=3 (e.g. strict startAt format).
    if daily_out:
        by_month: dict[str, float] = {}
        for day_key, val in daily_out.items():
            ym = day_key[:7]
            by_month[ym] = round(by_month.get(ym, 0.0) + val, 3)
        for ym, val in by_month.items():
            if ym not in monthly_out:
                monthly_out[ym] = val

    return {"daily": daily_out, "monthly": monthly_out}
