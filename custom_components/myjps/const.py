"""Constants for the MyJPS integration."""

import os

DOMAIN = "myjps"
BASE_URL = "https://uapi.myjps.net"
PUBLIC_OUTAGE_URL = (
    "https://jps-generation-mix-public.s3.us-east-1.amazonaws.com"
    "/web/CurrentOutageInformation.json"
)
USER_AGENT = "okhttp/5.1.0"

CONF_EMAIL = "email"
CONF_PASSWORD = "password"
CONF_ENCRYPTION_KEY = "encryption_key"
CONF_ENCRYPTION_IV = "encryption_iv"
CONF_ACCESS_TOKEN = "access_token"
CONF_REFRESH_TOKEN = "refresh_token"
CONF_USER_ID = "user_id"
CONF_TOKEN_EXPIRES_AT = "token_expires_at"
CONF_ENABLE_OUTAGES = "enable_outages"
CONF_SHOW_IN_SIDEBAR = "show_in_sidebar"
CONF_SCAN_INTERVAL = "scan_interval"
CONF_SHOW_COMBINED_CARD = "show_combined_card"
CONF_SOLAR_ENERGY_ENTITY = "solar_energy_entity"
CONF_SOLAR_BATTERY_ENTITY = "solar_battery_entity"
CONF_SOLAR_LOAD_ENTITY = "solar_load_entity"

DEFAULT_SCAN_INTERVAL_MINUTES = 60
DEFAULT_OUTAGE_SCAN_MINUTES = 10

# Optional defaults loaded from environment variables (leave blank in git).
DEFAULT_ENCRYPTION_KEY = os.environ.get("JPS_ENCRYPTION_IV", "Yq3t6w9z$C&F)H@McQfTjWnZr4u7x!A%")
DEFAULT_ENCRYPTION_IV = os.environ.get("JPS_ENCRYPTION_KEY", "t6w9z$C&F)J@NcRfUjXn2r5u8x!A%D*G")

PLATFORMS = ["sensor", "binary_sensor", "button"]
