"""Config flow for MyJPS integration."""

from __future__ import annotations

import logging
from typing import Any

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import EntitySelector, EntitySelectorConfig

from .api import MyJPSAuthError, MyJPSClient, MyJPSError
from .const import (
    CONF_ACCESS_TOKEN,
    CONF_EMAIL,
    CONF_ENABLE_OUTAGES,
    CONF_ENCRYPTION_IV,
    CONF_ENCRYPTION_KEY,
    CONF_PASSWORD,
    CONF_REFRESH_TOKEN,
    CONF_SCAN_INTERVAL,
    CONF_SHOW_COMBINED_CARD,
    CONF_SHOW_IN_SIDEBAR,
    CONF_SOLAR_BATTERY_ENTITY,
    CONF_SOLAR_ENERGY_ENTITY,
    CONF_SOLAR_LOAD_ENTITY,
    CONF_TOKEN_EXPIRES_AT,
    CONF_USER_ID,
    DEFAULT_ENCRYPTION_IV,
    DEFAULT_ENCRYPTION_KEY,
    DEFAULT_SCAN_INTERVAL_MINUTES,
    DOMAIN,
)

_LOGGER = logging.getLogger(__name__)


class MyJPSConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a config flow for MyJPS."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> config_entries.FlowResult:
        """Show login form (email + password, optional encryption key/IV)."""
        errors: dict[str, str] = {}

        if user_input is not None:
            email = user_input[CONF_EMAIL].strip()
            password = user_input[CONF_PASSWORD]
            enc_key = (
                user_input.get(CONF_ENCRYPTION_KEY) or DEFAULT_ENCRYPTION_KEY
            ).strip()
            enc_iv = (
                user_input.get(CONF_ENCRYPTION_IV) or DEFAULT_ENCRYPTION_IV
            ).strip()

            if not enc_key or not enc_iv:
                errors["base"] = "missing_crypto_config"
            else:
                session = async_get_clientsession(self.hass)
                client = MyJPSClient(session)
                try:
                    auth = await client.async_login(email, password, enc_key, enc_iv)
                except MyJPSAuthError:
                    errors["base"] = "invalid_auth"
                except MyJPSError:
                    errors["base"] = "cannot_connect"
                except Exception:  # pylint: disable=broad-except
                    _LOGGER.exception("Unexpected error during MyJPS login")
                    errors["base"] = "unknown"
                else:
                    await self.async_set_unique_id(f"myjps_{auth['user_id'] or email}")
                    self._abort_if_unique_id_configured()
                    return self.async_create_entry(
                        title=f"MyJPS ({email})",
                        data={
                            CONF_EMAIL: email,
                            CONF_ACCESS_TOKEN: auth["access_token"],
                            CONF_REFRESH_TOKEN: auth["refresh_token"],
                            CONF_USER_ID: auth["user_id"],
                            CONF_TOKEN_EXPIRES_AT: auth["token_expires_at"],
                            CONF_ENABLE_OUTAGES: user_input.get(
                                CONF_ENABLE_OUTAGES, True
                            ),
                            CONF_SHOW_IN_SIDEBAR: user_input.get(
                                CONF_SHOW_IN_SIDEBAR, True
                            ),
                            CONF_SCAN_INTERVAL: user_input.get(
                                CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL_MINUTES
                            ),
                        },
                    )

        fields: dict[Any, Any] = {
            vol.Required(CONF_EMAIL): str,
            vol.Required(CONF_PASSWORD): str,
            vol.Optional(CONF_ENABLE_OUTAGES, default=True): bool,
            vol.Optional(CONF_SHOW_IN_SIDEBAR, default=True): bool,
            vol.Optional(
                CONF_SCAN_INTERVAL, default=DEFAULT_SCAN_INTERVAL_MINUTES
            ): vol.All(vol.Coerce(int), vol.Range(min=15, max=720)),
        }

        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema(fields),
            errors=errors,
        )

    @staticmethod
    @callback
    def async_get_options_flow(
        config_entry: config_entries.ConfigEntry,
    ) -> config_entries.OptionsFlow:
        """Return the options flow handler."""
        return MyJPSOptionsFlow()


class MyJPSOptionsFlow(config_entries.OptionsFlow):
    """Handle Configure options for MyJPS."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> config_entries.FlowResult:
        """Manage integration options."""
        if user_input is not None:
            return self.async_create_entry(title="", data=user_input)

        current_outages = self.config_entry.options.get(
            CONF_ENABLE_OUTAGES,
            self.config_entry.data.get(CONF_ENABLE_OUTAGES, True),
        )
        current_sidebar = self.config_entry.options.get(
            CONF_SHOW_IN_SIDEBAR,
            self.config_entry.data.get(CONF_SHOW_IN_SIDEBAR, True),
        )
        current_interval = self.config_entry.options.get(
            CONF_SCAN_INTERVAL,
            self.config_entry.data.get(
                CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL_MINUTES
            ),
        )
        current_combined = self.config_entry.options.get(
            CONF_SHOW_COMBINED_CARD, True
        )
        current_solar_energy = self.config_entry.options.get(CONF_SOLAR_ENERGY_ENTITY)
        current_solar_battery = self.config_entry.options.get(CONF_SOLAR_BATTERY_ENTITY)
        current_solar_load = self.config_entry.options.get(CONF_SOLAR_LOAD_ENTITY)

        schema: dict[Any, Any] = {
            vol.Optional(CONF_ENABLE_OUTAGES, default=current_outages): bool,
            vol.Optional(CONF_SHOW_IN_SIDEBAR, default=current_sidebar): bool,
            vol.Optional(
                CONF_SCAN_INTERVAL, default=current_interval
            ): vol.All(vol.Coerce(int), vol.Range(min=15, max=720)),
            vol.Optional(CONF_SHOW_COMBINED_CARD, default=current_combined): bool,
            vol.Optional(
                CONF_SOLAR_ENERGY_ENTITY,
                description={"suggested_value": current_solar_energy}
                if current_solar_energy
                else None,
            ): EntitySelector(
                EntitySelectorConfig(domain="sensor", device_class="energy")
            ),
            vol.Optional(
                CONF_SOLAR_BATTERY_ENTITY,
                description={"suggested_value": current_solar_battery}
                if current_solar_battery
                else None,
            ): EntitySelector(
                EntitySelectorConfig(domain="sensor", device_class="battery")
            ),
            vol.Optional(
                CONF_SOLAR_LOAD_ENTITY,
                description={"suggested_value": current_solar_load}
                if current_solar_load
                else None,
            ): EntitySelector(
                EntitySelectorConfig(domain="sensor", device_class="power")
            ),
        }

        return self.async_show_form(
            step_id="init",
            data_schema=vol.Schema(schema),
        )
