"""Geo-location platform for MyJPS live islandwide outages.

Publishes each active JPS outage with valid GPS coordinates as a native
Home Assistant geo_location entity so it automatically appears on /map.
"""

from __future__ import annotations

from math import asin, cos, radians, sin, sqrt
from typing import Any

from homeassistant.components.geo_location import GeolocationEvent
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import CONF_ENABLE_OUTAGES, DOMAIN
from .coordinator import MyJPSCoordinator

SOURCE = "myjps"


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    dlat = radians(lat2 - lat1)
    dlon = radians(lon2 - lon1)
    a = sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2) ** 2
    return round(2 * r * asin(sqrt(a)), 2)


def _outage_key(item: dict[str, Any]) -> str | None:
    num = item.get("outage_number")
    if num:
        return str(num)
    return None


def _parse_coords(item: dict[str, Any]) -> tuple[float, float] | None:
    lat_raw = item.get("outage_location_y")
    lon_raw = item.get("outage_location_x")
    if lat_raw is None or lon_raw is None:
        return None
    try:
        lat = float(lat_raw)
        lon = float(lon_raw)
    except (TypeError, ValueError):
        return None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    return (lat, lon)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up MyJPS outage geo_location entities."""
    enable_outages = entry.options.get(
        CONF_ENABLE_OUTAGES, entry.data.get(CONF_ENABLE_OUTAGES, True)
    )
    if not enable_outages:
        return

    coordinator: MyJPSCoordinator = hass.data[DOMAIN][entry.entry_id]
    tracked: dict[str, MyJPSOutageEvent] = {}

    @callback
    def _async_sync_outages() -> None:
        outages = (coordinator.data or {}).get("outages") or []
        seen: set[str] = set()
        to_add: list[MyJPSOutageEvent] = []

        for item in outages:
            key = _outage_key(item)
            coords = _parse_coords(item)
            if not key or not coords:
                continue
            seen.add(key)
            if key in tracked:
                tracked[key].update_from_outage(item, coords)
            else:
                ev = MyJPSOutageEvent(hass, key, item, coords)
                tracked[key] = ev
                to_add.append(ev)

        if to_add:
            async_add_entities(to_add)

        removed = [k for k in tracked if k not in seen]
        for k in removed:
            entity = tracked.pop(k)
            hass.async_create_task(entity.async_remove(force_remove=True))

    _async_sync_outages()
    entry.async_on_unload(coordinator.async_add_listener(_async_sync_outages))


class MyJPSOutageEvent(GeolocationEvent):
    """Represents a single active JPS outage on Home Assistant's Map."""

    _attr_should_poll = False
    _attr_source = SOURCE
    _attr_unit_of_measurement = "km"

    def __init__(
        self,
        hass: HomeAssistant,
        outage_key: str,
        item: dict[str, Any],
        coords: tuple[float, float],
    ) -> None:
        self.hass = hass
        self._outage_key = outage_key
        self._attr_unique_id = f"myjps_outage_{outage_key}"
        self._apply(item, coords)

    def _apply(self, item: dict[str, Any], coords: tuple[float, float]) -> None:
        lat, lon = coords
        addr = item.get("outage_address") or "JPS Outage"
        parish = item.get("outage_parish") or ""
        outage_type = item.get("outage_type") or "Outage"
        customers = item.get("total_customers_affected")
        self._outage_type = str(outage_type)
        self._attr_name = f"{addr}" + (f" ({parish})" if parish else "")
        self._attr_latitude = lat
        self._attr_longitude = lon
        self._attr_icon = (
            "mdi:calendar-alert"
            if str(outage_type).lower() == "planned"
            else "mdi:transmission-tower-off"
        )
        self._attr_entity_picture = (
            "/myjps_static/outage-planned.svg"
            if str(outage_type).lower() == "planned"
            else "/myjps_static/outage-unplanned.svg"
        )
        home_lat = self.hass.config.latitude
        home_lon = self.hass.config.longitude
        if home_lat is not None and home_lon is not None:
            self._attr_distance = _haversine_km(home_lat, home_lon, lat, lon)
        else:
            self._attr_distance = None
        self._attr_extra_state_attributes = {
            "outage_number": self._outage_key,
            "address": addr,
            "parish": parish,
            "outage_type": outage_type,
            "outage_status": item.get("outage_status"),
            "customers_affected": customers,
            "started": item.get("outage_start_date"),
            "eta": item.get("estimated_restoration_date"),
        }

    @callback
    def update_from_outage(
        self, item: dict[str, Any], coords: tuple[float, float]
    ) -> None:
        """Update entity attributes in place when poll refreshes."""
        self._apply(item, coords)
        if self.entity_id:
            self.async_write_ha_state()

