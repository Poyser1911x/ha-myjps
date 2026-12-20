"""Button platform for MyJPS."""

from __future__ import annotations

from homeassistant.components.button import ButtonEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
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
    """Set up MyJPS buttons."""
    coordinator: MyJPSCoordinator = hass.data[DOMAIN][entry.entry_id]
    entities = [
        MyJPSCheckMeterButton(coordinator, acct_num)
        for acct_num in coordinator.data.get("accounts", {})
    ]
    async_add_entities(entities)


class MyJPSCheckMeterButton(CoordinatorEntity[MyJPSCoordinator], ButtonEntity):
    """Button to trigger RequestMeterServiceCheck for an account."""

    _attr_has_entity_name = True
    _attr_name = "Check Meter Status"
    _attr_icon = "mdi:radar"

    def __init__(self, coordinator: MyJPSCoordinator, account_number: str) -> None:
        super().__init__(coordinator)
        self._account_number = account_number

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_check_meter_status"

    @property
    def device_info(self) -> DeviceInfo:
        acct = self.coordinator.data.get("accounts", {}).get(self._account_number, {})
        meter = acct.get("meter_number", "unknown")
        return DeviceInfo(
            identifiers={(DOMAIN, self._account_number)},
            name=f"JPS Account {self._account_number}",
            manufacturer="Jamaica Public Service",
            model=f"Meter {meter}",
        )

    async def async_press(self) -> None:
        """Check if a request is already in progress, then trigger a meter check."""
        status = await self.coordinator.client.async_get_current_meter_check_status(
            self._account_number
        )
        can_perform = status.get("canPerformCheck")
        service_status = str(status.get("serviceCheckStatus") or "").strip().lower()
        if can_perform is False or service_status == "in progress":
            # Sync latest state so UI disables the button too.
            await self.coordinator.async_request_refresh()
            msg = (
                status.get("message")
                or "A meter status check is already in progress."
            )
            raise HomeAssistantError(msg)

        await self.coordinator.client.async_request_meter_check(self._account_number)
        await self.coordinator.async_request_refresh()
