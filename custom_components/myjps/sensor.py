"""Sensor platform for MyJPS."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any
from zoneinfo import ZoneInfo

JAMAICA_TZ = ZoneInfo("America/Jamaica")

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorStateClass,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import UnitOfEnergy
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import CONF_ENABLE_OUTAGES, DOMAIN
from .coordinator import MyJPSCoordinator


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up MyJPS sensors from a config entry."""
    coordinator: MyJPSCoordinator = hass.data[DOMAIN][entry.entry_id]
    entities: list[SensorEntity] = []

    for acct_num in coordinator.data.get("accounts", {}):
        entities.extend(
            [
                MyJPSDailyUsageSensor(coordinator, acct_num),
                MyJPSHourlyUsageSensor(coordinator, acct_num),
                MyJPSMeterStatusSensor(coordinator, acct_num),
                MyJPSLastMeterCheckSensor(coordinator, acct_num),
                MyJPSServiceStatusSensor(coordinator, acct_num),
                MyJPSBalanceOutstandingSensor(coordinator, acct_num),
                MyJPSCurrentBillSensor(coordinator, acct_num),
                MyJPSLatestBillPdfSensor(coordinator, acct_num),
                MyJPSBillDueDateSensor(coordinator, acct_num),
                MyJPSCurrentPeriodUsageSensor(coordinator, acct_num),
                MyJPSCurrentPeriodChargesSensor(coordinator, acct_num),
                MyJPSProjectedUsageSensor(coordinator, acct_num),
                MyJPSProjectedBillSensor(coordinator, acct_num),
                MyJPSMonthlyBudgetSensor(coordinator, acct_num),
                MyJPSLastBilledUsageSensor(coordinator, acct_num),
            ]
        )

    entities.extend(
        [
            MyJPSUnreadNotificationsSensor(coordinator),
            MyJPSLatestNotificationSensor(coordinator),
        ]
    )

    if entry.options.get(
        CONF_ENABLE_OUTAGES, entry.data.get(CONF_ENABLE_OUTAGES, True)
    ):
        entities.extend(
            [
                MyJPSActiveOutagesSensor(coordinator),
                MyJPSCustomersAffectedSensor(coordinator),
            ]
        )

    async_add_entities(entities)


class _MyJPSAccountSensor(CoordinatorEntity[MyJPSCoordinator], SensorEntity):
    """Base sensor for a single JPS account."""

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


class MyJPSDailyUsageSensor(_MyJPSAccountSensor):
    """Latest daily kWh usage sensor."""

    _attr_name = "Daily Usage"
    _attr_device_class = SensorDeviceClass.ENERGY
    _attr_native_unit_of_measurement = UnitOfEnergy.KILO_WATT_HOUR
    _attr_state_class = SensorStateClass.TOTAL

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_daily_usage"

    @property
    def native_value(self) -> float | None:
        item = self._account.get("latest_daily")
        return item.get("usageValue") if item else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        item = self._account.get("latest_daily") or {}
        return {
            "read_date": item.get("readDate"),
            "meter_number": self._account.get("meter_number"),
            "daily_history": self._account.get("daily_history", []),
        }


class MyJPSHourlyUsageSensor(_MyJPSAccountSensor):
    """Latest hourly kWh usage reading."""

    _attr_name = "Latest Hourly Usage"
    _attr_device_class = SensorDeviceClass.ENERGY
    _attr_native_unit_of_measurement = UnitOfEnergy.KILO_WATT_HOUR

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_hourly_usage"

    @property
    def native_value(self) -> float | None:
        item = self._account.get("latest_hourly")
        return item.get("usageValue") if item else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        item = self._account.get("latest_hourly") or {}
        return {
            "read_date": item.get("readDate"),
            "meter_number": self._account.get("meter_number"),
            "hourly_history": self._account.get("hourly_history", []),
        }


class MyJPSMeterStatusSensor(_MyJPSAccountSensor):
    """Latest meter check service status."""

    _attr_name = "Meter Status"
    _attr_icon = "mdi:meter-electric"

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_meter_status"

    @property
    def native_value(self) -> str | None:
        req = self._account.get("latest_status") or {}
        res = req.get("requestResult") or {}
        return res.get("serviceStatus") or req.get("requestStatus")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        req = self._account.get("latest_status") or {}
        res = req.get("requestResult") or {}
        history = self._account.get("status_history") or []
        cur_check = self._account.get("current_meter_check") or {}
        check_status = cur_check.get("serviceCheckStatus")
        can_perform = cur_check.get("canPerformCheck")
        in_progress = (
            can_perform is False
            or str(check_status or "").strip().lower() == "in progress"
        )
        return {
            "description": res.get("description"),
            "meter_number": req.get("meterNumber"),
            "account_number": self._account_number,
            "request_id": req.get("requestId"),
            "completion_date": res.get("completionDate"),
            "last_duration": history[0].get("duration") if history else None,
            "status_history": history,
            "check_service_status": check_status,
            "can_perform_check": True if can_perform is None else bool(can_perform),
            "check_in_progress": in_progress,
            "check_message": cur_check.get("message"),
        }


class MyJPSLastMeterCheckSensor(_MyJPSAccountSensor):
    """Timestamp of the most recent meter service check."""

    _attr_name = "Last Meter Check"
    _attr_device_class = SensorDeviceClass.TIMESTAMP

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_last_meter_check"

    @property
    def native_value(self) -> datetime | None:
        req = self._account.get("latest_status") or {}
        raw = req.get("requestDate")
        if not raw:
            return None
        try:
            dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=JAMAICA_TZ)
            return dt
        except ValueError:
            return None


def _to_float(val: Any) -> float | None:
    if val is None or val == "":
        return None
    try:
        return float(str(val).replace(",", "").strip())
    except ValueError:
        return None


class MyJPSBalanceOutstandingSensor(_MyJPSAccountSensor):
    """Current outstanding balance for a JPS account."""

    _attr_name = "Balance Outstanding"
    _attr_device_class = SensorDeviceClass.MONETARY
    _attr_native_unit_of_measurement = "JMD"
    _attr_icon = "mdi:currency-usd"

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_balance_outstanding"

    @property
    def native_value(self) -> float | None:
        info = self._account.get("postpaid_info") or {}
        return _to_float(info.get("balanceOutstanding"))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        info = self._account.get("postpaid_info") or {}
        return {
            "display": info.get("balanceOutstandingDisplay"),
            "bill_balance": _to_float(info.get("billBalance")),
            "current_charges": _to_float(info.get("currentCharges")),
            "billed_usage_kwh": _to_float(info.get("billedUsage")),
            "bill_date": info.get("billDate"),
            "bill_due_date": info.get("billDueDate"),
        }


class MyJPSCurrentBillSensor(_MyJPSAccountSensor):
    """Latest billed current charges for a JPS account."""

    _attr_name = "Current Bill"
    _attr_device_class = SensorDeviceClass.MONETARY
    _attr_native_unit_of_measurement = "JMD"
    _attr_icon = "mdi:file-document-outline"

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_current_bill"

    @property
    def native_value(self) -> float | None:
        info = self._account.get("postpaid_info") or {}
        return _to_float(info.get("currentCharges"))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        info = self._account.get("postpaid_info") or {}
        bills = self._account.get("bill_locations") or []
        latest_bill = bills[-1] if bills else {}
        return {
            "billed_usage_kwh": _to_float(info.get("billedUsage")),
            "bill_date": info.get("billDate"),
            "bill_due_date": info.get("billDueDate"),
            "latest_bill_pdf_url": latest_bill.get("billPdfURL"),
            "latest_bill_image_url": latest_bill.get("billImageUrl"),
            "bills": bills,
        }


class MyJPSLatestBillPdfSensor(_MyJPSAccountSensor):
    """URL of the latest bill PDF (with all past bill links in attributes)."""

    _attr_name = "Latest Bill PDF"
    _attr_icon = "mdi:file-pdf-box"

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_latest_bill_pdf"

    @property
    def native_value(self) -> str | None:
        bills = self._account.get("bill_locations") or []
        if not bills:
            return None
        return bills[-1].get("billPdfURL")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        bills = list(reversed(self._account.get("bill_locations") or []))
        latest = bills[0] if bills else {}
        return {
            "latest_bill_date": latest.get("billDate"),
            "latest_bill_image_url": latest.get("billImageUrl"),
            "bill_count": len(bills),
            "bills": bills,
        }


class MyJPSServiceStatusSensor(_MyJPSAccountSensor):
    """Account connection/service status (e.g. Connected)."""

    _attr_name = "Service Status"
    _attr_icon = "mdi:transmission-tower"

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_service_status"

    @property
    def native_value(self) -> str | None:
        return self._account.get("service_status")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {
            "account_number": self._account_number,
            "service_address": self._account.get("service_address"),
            "parish": self._account.get("parish"),
            "account_type": self._account.get("account_type"),
            "revenue_class": self._account.get("revenue_class"),
            "is_ami_meter": self._account.get("is_ami_meter"),
            "meter_number": self._account.get("meter_number"),
        }


class MyJPSCurrentPeriodUsageSensor(_MyJPSAccountSensor):
    """Current billing cycle usage so far (kWh)."""

    _attr_name = "Current Period Usage"
    _attr_device_class = SensorDeviceClass.ENERGY
    _attr_native_unit_of_measurement = UnitOfEnergy.KILO_WATT_HOUR

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_current_period_usage"

    @property
    def native_value(self) -> float | None:
        cur = self._account.get("current_usage") or {}
        return _to_float(cur.get("currentUsage"))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        cur = self._account.get("current_usage") or {}
        return {
            "period_start_date": cur.get("periodStartDate"),
            "period_end_date": cur.get("periodEndDate"),
            "period_days": cur.get("periodDos"),
            "current_day": cur.get("currentDos"),
        }


class MyJPSCurrentPeriodChargesSensor(_MyJPSAccountSensor):
    """Current billing cycle estimated charges so far (JMD)."""

    _attr_name = "Current Period Charges"
    _attr_device_class = SensorDeviceClass.MONETARY
    _attr_native_unit_of_measurement = "JMD"
    _attr_icon = "mdi:cash"

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_current_period_charges"

    @property
    def native_value(self) -> float | None:
        cur = self._account.get("current_usage") or {}
        return _to_float(cur.get("currentUsageCharges"))


class MyJPSProjectedUsageSensor(_MyJPSAccountSensor):
    """Projected usage for the current billing cycle (kWh)."""

    _attr_name = "Projected Usage"
    _attr_device_class = SensorDeviceClass.ENERGY
    _attr_native_unit_of_measurement = UnitOfEnergy.KILO_WATT_HOUR
    _attr_icon = "mdi:chart-line"

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_projected_usage"

    @property
    def native_value(self) -> float | None:
        cur = self._account.get("current_usage") or {}
        return _to_float(cur.get("projectedUsage"))


class MyJPSProjectedBillSensor(_MyJPSAccountSensor):
    """Projected bill amount for the current billing cycle (JMD)."""

    _attr_name = "Projected Bill"
    _attr_device_class = SensorDeviceClass.MONETARY
    _attr_native_unit_of_measurement = "JMD"
    _attr_icon = "mdi:cash-fast"

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_projected_bill"

    @property
    def native_value(self) -> float | None:
        cur = self._account.get("current_usage") or {}
        return _to_float(cur.get("projectedUsageCharges"))


class MyJPSMonthlyBudgetSensor(_MyJPSAccountSensor):
    """Configured monthly usage budget (JMD)."""

    _attr_name = "Monthly Budget"
    _attr_device_class = SensorDeviceClass.MONETARY
    _attr_native_unit_of_measurement = "JMD"
    _attr_icon = "mdi:wallet-outline"

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_monthly_budget"

    @property
    def native_value(self) -> float | None:
        cur = self._account.get("current_usage") or {}
        return _to_float(cur.get("monthlyBudget"))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        cur = self._account.get("current_usage") or {}
        return {
            "is_over_budget": cur.get("isOverBudget"),
            "budget_exceeded_amount": _to_float(cur.get("budgetExceededAmount")),
        }


class MyJPSLastBilledUsageSensor(_MyJPSAccountSensor):
    """Most recent monthly billed usage (with full history in attributes)."""

    _attr_name = "Last Billed Usage"
    _attr_device_class = SensorDeviceClass.ENERGY
    _attr_native_unit_of_measurement = UnitOfEnergy.KILO_WATT_HOUR
    _attr_icon = "mdi:calendar-month"

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_last_billed_usage"

    @property
    def native_value(self) -> float | None:
        items = self._account.get("monthly_usage") or []
        if not items:
            return None
        return _to_float(items[-1].get("usage"))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        items = self._account.get("monthly_usage") or []
        latest = items[-1] if items else {}
        return {
            "interval_start_time": latest.get("intervalStartTime"),
            "monthly_history": items,
        }


class _MyJPSNotificationSensor(CoordinatorEntity[MyJPSCoordinator], SensorEntity):
    """Base sensor for user-level JPS notifications."""

    _attr_has_entity_name = True

    @property
    def device_info(self) -> DeviceInfo:
        return DeviceInfo(
            identifiers={(DOMAIN, "notifications")},
            name="JPS Notifications",
            manufacturer="Jamaica Public Service",
            model="Account Notifications",
        )


class MyJPSUnreadNotificationsSensor(_MyJPSNotificationSensor):
    """Count of unread MyJPS notifications."""

    _attr_name = "Unread Notifications"
    _attr_icon = "mdi:bell-badge"
    _attr_state_class = SensorStateClass.MEASUREMENT

    @property
    def unique_id(self) -> str:
        return "myjps_unread_notifications"

    @property
    def native_value(self) -> int:
        data = self.coordinator.data.get("notifications") or {}
        return int(data.get("unreadCount") or 0)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        data = self.coordinator.data.get("notifications") or {}
        return {
            "total_notifications": data.get("totalNotifications"),
            "read_count": data.get("readCount"),
            "notifications": (data.get("notifications") or [])[:15],
        }


class MyJPSLatestNotificationSensor(_MyJPSNotificationSensor):
    """Title and details of the most recent MyJPS notification."""

    _attr_name = "Latest Notification"
    _attr_icon = "mdi:bell-outline"

    @property
    def unique_id(self) -> str:
        return "myjps_latest_notification"

    @property
    def native_value(self) -> str | None:
        data = self.coordinator.data.get("notifications") or {}
        items = data.get("notifications") or []
        if not items:
            return None
        return items[0].get("title")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        data = self.coordinator.data.get("notifications") or {}
        items = data.get("notifications") or []
        latest = items[0] if items else {}
        return {
            "message": latest.get("message"),
            "event_type": latest.get("eventType"),
            "date_sent": latest.get("dateSent"),
            "state": latest.get("state"),
        }


class MyJPSBillDueDateSensor(_MyJPSAccountSensor):
    """Due date for the latest JPS bill."""

    _attr_name = "Bill Due Date"
    _attr_device_class = SensorDeviceClass.DATE
    _attr_icon = "mdi:calendar-clock"

    @property
    def unique_id(self) -> str:
        return f"myjps_{self._account_number}_bill_due_date"

    @property
    def native_value(self) -> date | None:
        info = self._account.get("postpaid_info") or {}
        raw = info.get("billDueDate")
        if not raw:
            return None
        try:
            return date.fromisoformat(str(raw).split("T", 1)[0])
        except ValueError:
            return None


class _MyJPSOutageSensor(CoordinatorEntity[MyJPSCoordinator], SensorEntity):
    """Base sensor for the public JPS outage feed."""

    _attr_has_entity_name = True

    @property
    def device_info(self) -> DeviceInfo:
        return DeviceInfo(
            identifiers={(DOMAIN, "public_outages")},
            name="JPS Grid Outages",
            manufacturer="Jamaica Public Service",
            model="Public Outage Feed",
        )


class MyJPSActiveOutagesSensor(_MyJPSOutageSensor):
    """Count of active islandwide outages."""

    _attr_name = "Active Outages"
    _attr_icon = "mdi:transmission-tower-off"
    _attr_state_class = SensorStateClass.MEASUREMENT

    @property
    def unique_id(self) -> str:
        return "myjps_public_active_outages"

    @property
    def native_value(self) -> int:
        return len(self.coordinator.data.get("outages", []))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"outages": self.coordinator.data.get("outages", [])}


class MyJPSCustomersAffectedSensor(_MyJPSOutageSensor):
    """Total customers currently affected by outages."""

    _attr_name = "Customers Affected"
    _attr_icon = "mdi:account-alert"
    _attr_state_class = SensorStateClass.MEASUREMENT

    @property
    def unique_id(self) -> str:
        return "myjps_public_customers_affected"

    @property
    def native_value(self) -> int:
        return sum(
            int(o.get("total_customers_affected") or 0)
            for o in self.coordinator.data.get("outages", [])
        )
