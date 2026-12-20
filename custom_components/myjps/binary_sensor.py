"""Binary sensor platform for MyJPS."""

from __future__ import annotations

from typing import Any

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import MyJPSCoordinator


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up MyJPS binary sensors."""
    coordinator: MyJPSCoordinator = hass.data[DOMAIN][entry.entry_id]
    entities: list[BinarySensorEntity] = []
    for acct_num in coordinator.data.get("accounts", {}):
        entities.extend(
            [
                MyJPSInOutageBinarySensor(coordinator, acct_num),
                MyJPSOverBudgetBinarySensor(coordinator, acct_num),
            ]
        )
    async_add_entities(entities)


class _MyJPSAccountBinarySensor(
    CoordinatorEntity[MyJPSCoordinator], BinarySensorEntity
):
    """Base binary sensor for a JPS account."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: MyJPSCoordinator, account_number: str) -> None:
        super().__init__(coordinator)
        self._account_number = account_number

    @property
    def _account(self) -> dict[str, Any]:
        return self.coordinator.data.get("accounts", {}).get(self._account_number, {})

    @property
    def device_info(self) -> DeviceInfo:
        meter = self._account.get("meter_number", "unknown")
        return DeviceInfo(
            identifiers={(DOMAIN, self._account_number)},
            name=f"JPS Account {self._account_number}",
            manufacturer="Jamaica Public Service",
            model=f"Meter {meter}",
        )


class MyJPSInOutageBinarySensor(_MyJPSAccountBinarySensor):
    """True when the account is flagged in an active outage."""

    _attr_name = "In Outage"
    _attr_device_class = BinarySensorDeviceClass.PROBLEM

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_in_outage"

    @property
    def is_on(self) -> bool:
        return bool(self._account.get("is_in_outage"))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {
            "outage_number": self._account.get("outage_number"),
            "service_address": self._account.get("service_address"),
            "parish": self._account.get("parish"),
        }


class MyJPSOverBudgetBinarySensor(_MyJPSAccountBinarySensor):
    """True when projected/current usage exceeds the monthly budget."""

    _attr_name = "Over Budget"
    _attr_device_class = BinarySensorDeviceClass.PROBLEM

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_over_budget"

    @property
    def is_on(self) -> bool:
        cur = self._account.get("current_usage") or {}
        return bool(cur.get("isOverBudget"))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        cur = self._account.get("current_usage") or {}
        return {
            "monthly_budget": cur.get("monthlyBudget"),
            "budget_exceeded_amount": cur.get("budgetExceededAmount"),
            "projected_usage_charges": cur.get("projectedUsageCharges"),
        }
