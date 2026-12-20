# MyJPS Home Assistant Integration

Home Assistant custom integration, built-in sidebar dashboard, and Lovelace card for **Jamaica Public Service (`MyJPS`)**.

Tracks live electricity usage (hourly, daily, weekly, monthly), billing balances, cycle budget projections, meter service status checks, bill PDFs, notifications, and optional islandwide outages.

![MyJPS Energy Dashboard Demo](docs/dashboard-demo.png)

## Features
- **Built-in sidebar dashboard (`⚡ MyJPS`):** Automatically discovers every linked JPS account with live outage & clickable unread alert chips. Can be toggled on/off anytime from **Configure**.
- **Interactive usage chart (`myjps-card`):** Defaults to **Hourly (Today)** with dropdown switching between **Hourly**, **Daily**, **Weekly**, and **Monthly**, `<` / `>` date navigation, a native date picker, and modern floating tooltips.
- **Cycle budget tracking:** Shows current cycle kWh & estimated cost against your configured monthly budget (defaults to `JMD 10,000.00`) with a yellow **Projected Bill** marker.
- **Meter health timeline:** Compact status strip showing the latest check result, duration, and recent status dots — expands into a full check history timeline.
- **Manual meter checks:** **Check Meter Status** button runs on demand only (never on a timer).
- **Bill PDFs & images:** Expandable list of the last 12 bills with direct **PDF** and **Image** links.
- **Smart token management:** Automatically refreshes and persists tokens.
- **Zero-clutter updates:** Card preserves scroll positions and skips unnecessary re-renders on unrelated Home Assistant state changes.

## Installation

### Home Assistant Marketplace (Recommended)
1. Go to **Settings → Marketplace**.
2. Click **Add from link** and paste:
   ```text
   https://github.com/Poyser1911x/ha-myjps
   ```
3. Install **MyJPS** and restart Home Assistant.
4. Go to **Settings → Devices & Services → + Add Integration → MyJPS** and sign in.

### Manual
1. Copy `custom_components/myjps` into `<HA_CONFIG>/custom_components/myjps`.
2. Restart Home Assistant.
3. Add **MyJPS** under **Settings → Devices & Services → + Add Integration**.

## Configuration Options
After setup, open **Settings → Devices & Services → MyJPS → Configure** to adjust:

| Option | Default | Description |
| --- | --- | --- |
| **Include public JPS live outages** | `true` | Adds islandwide `Active Outages` and `Customers Affected` sensors. |
| **Show MyJPS dashboard in sidebar** | `true` | Registers or removes the built-in `MyJPS` sidebar panel. |
| **Poll interval (minutes)** | `60` | Background polling frequency (`15`–`720` minutes). |

## Custom Dashboard Card (`myjps-card`)
The card is bundled and auto-registered at `/myjps_static/myjps-card.js` — no separate HACS card install needed.

Add a **Manual** card to any dashboard using a placeholder prefix matching your entity IDs:

```yaml
type: custom:myjps-card
title: Main Residence
account_prefix: sensor.jps_account_100001_200001
default_budget: 10000
show_bills: true
```

*(If you renamed a device in Home Assistant, use the prefix before `_service_status` or `_daily_usage`.)*

## Service (`myjps.get_usage_history`)
Used internally by the chart for live on-demand queries and available in automations/Developer Tools:

```yaml
action: myjps.get_usage_history
data:
  account_number: "100001-200001"
  interval_type: Hourly # Hourly | Daily | Weekly | Monthly
  start_date: "2026-12-19"
  end_date: "2026-12-19"
```

## Entities
- **Per JPS account:**
  - `sensor` — **Daily Usage** (`kWh`)
  - `sensor` — **Latest Hourly Usage** (`kWh`)
  - `sensor` — **Last Billed Usage** (`kWh`, with monthly history attribute)
  - `sensor` — **Service Status** (`Connected`, meter number, service address, parish)
  - `sensor` — **Meter Status** (`Available` / `Unreachable`, with check timeline & durations)
  - `sensor` — **Last Meter Check** (`timestamp`, `America/Jamaica`)
  - `sensor` — **Balance Outstanding** (`JMD`)
  - `sensor` — **Current Bill** (`JMD`)
  - `sensor` — **Bill Due Date** (`date`)
  - `sensor` — **Latest Bill PDF** (URL, with up to 12 past bills in `bills` attribute)
  - `sensor` — **Current Period Usage** (`kWh`)
  - `sensor` — **Current Period Charges** (`JMD`)
  - `sensor` — **Projected Usage** (`kWh`)
  - `sensor` — **Projected Bill** (`JMD`)
  - `sensor` — **Monthly Budget** (`JMD`)
  - `binary_sensor` — **In Outage**
  - `binary_sensor` — **Over Budget**
  - `button` — **Check Meter Status** (manual only)
- **Account-wide (`JPS Notifications`):**
  - `sensor` — **Unread Notifications** (includes recent notifications list)
  - `sensor` — **Latest Notification**
- **Public grid outages (optional):**
  - `sensor` — **Active Outages**
  - `sensor` — **Customers Affected**

## Credits
Made by **D. Poyser** · [poyser.me](https://poyser.me)

## License
MIT
