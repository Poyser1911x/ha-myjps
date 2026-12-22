# MyJPS Home Assistant Integration

Home Assistant custom integration, built-in sidebar dashboard, and Lovelace card for **Jamaica Public Service (`MyJPS`)**.

Tracks live electricity usage (hourly, daily, weekly, monthly), billing balances, cycle budget projections, meter service status checks, bill PDFs, notifications, optional islandwide outages, and optional combined whole-property solar savings.

> **Jump to:** [Screenshots](#screenshots) · [Combined Solar & Deye Integration](#combined-solar--deye-integration) · [Features](#features) · [Installation](#installation) · [Services](#services)

![MyJPS Energy Dashboard Demo](docs/dashboard-demo.png)

## Screenshots

| Monthly & Weekly Views | Expanded Meter History & Bills |
| :---: | :---: |
| ![Monthly and Weekly Views](docs/demo-weekly-monthly.png) | ![Meter History and Bills Drawer](docs/demo-drawers.png) |

| Dark Theme & Daily View | Unread Alerts Modal |
| :---: | :---: |
| ![Dark Theme and Daily View](docs/demo-dark.png) | ![Unread Alerts Modal](docs/demo-alerts-modal.png) |

## Combined Solar & Deye Integration

Optionally display a **Combined Property Energy** card at the top of the dashboard that stacks **all discovered JPS accounts** together with **whole-property Solar production (`kWh`)** and calculates estimated **Solar Savings (`~JMD`)** across every hour, day, week, and month.

- **Zero hardcoded sensor names** — uses Home Assistant's native entity pickers, so it works with **DeyeCloud**, **Sunsynk**, **Solarman**, **Enphase**, or any energy sensor with `state_class: total_increasing`.
- **Zero ongoing solar API calls** — reads live & historical solar data straight from Home Assistant's **Long-Term Statistics** (`recorder/statistics_during_period`).
- **Multi-account accurate** — ideal when one inverter/station feeds multiple JPS meters (never pretends to split solar per meter).
- **Theme-matched flush stacked chart** — custom Fire-tablet-safe interval dropdown, rounded bar hover spotlight, and crisp breakdown tooltips.

### Solar Savings Demo Cards

![Full Combined MyJPS & Solar Dashboard](docs/demo-combined-full.png)

| Daily Savings (`Dec 10 – Dec 20`) | Weekly Savings (`Oct 25 – Dec 20`) | Monthly Savings (`Jan – Dec 2026`) |
| :---: | :---: | :---: |
| ![Combined Daily Solar Savings](docs/demo-combined-daily.png) | ![Combined Weekly Solar Savings](docs/demo-combined-weekly.png) | ![Combined Monthly Solar Savings](docs/demo-combined-monthly.png) |

### Setup (DeyeCloud, Sunsynk, Solarman, etc.)
1. Go to **Settings → Devices & Services → MyJPS → Configure → General & Solar Settings**.
2. Enable **Show Combined Property Energy card**.
3. Pick your sensors using the dropdowns:
   - **Solar production energy sensor (`kWh`)** — required to show the card (e.g. `Solar Generation Today` from DeyeCloud or Sunsynk).
   - **Solar battery SOC sensor (`%`)** — optional, shown in the **Whole Property · Solar** strip.
   - **Solar load power sensor (`W`/`kW`)** — optional, auto-converts `W` → `kW`.
4. Click **Submit** and refresh the **MyJPS** dashboard.

### One-Time Deye Cloud Backfill (Optional)
Home Assistant's Long-Term Statistics only begin recording from the day you add your solar integration to HA. If you use **Deye Cloud**, you can run a **one-time backfill** right inside MyJPS to import older daily & monthly solar history:

1. Create or open your app at [developer.deyecloud.com](https://developer.deyecloud.com) (**Application** tab) to get your **App ID** and **App Secret**.
2. Note your region's **Base URL**:
   - **EU / Global:** `https://eu1-developer.deyecloud.com/v1.0` *(default)*
   - **US / Americas:** `https://us1-developer.deyecloud.com/v1.0`
3. In Home Assistant, go to **Settings → Devices & Services → MyJPS → Configure → Backfill Solar History (One-time Deye Cloud import)**.
4. Enter your Deye **Base URL**, **Email**, **Password**, **App ID**, **App Secret**, optional **Station ID** *(auto-picks your first station if blank)*, **Start month** (`YYYY-MM`), and **End month** (`YYYY-MM`).
5. Click **Submit**.

> **Privacy & Quota:** The backfill makes only **~3–4 API calls one time**, saves daily and monthly `kWh` totals permanently to `.storage/myjps_solar_backfill` (automatically deriving monthly totals from daily records if needed), **never runs on a timer**, and **immediately discards your Deye password and App Secret** without saving them.

## Features
- **Built-in sidebar dashboard (`⚡ MyJPS`):** Automatically discovers every linked JPS account with live outage, clickable unread alerts (**Mark as read**), a manual **Refresh** button, and a **16-theme picker** (defaulting to JPS **Light** / **Dark**). Can be toggled on/off anytime from **Configure**.
- **Interactive usage chart (`myjps-card`):** Defaults to **Hourly (Today)** with switching between **Hourly**, **Daily**, **Weekly**, and **Monthly**, custom frosted calendar & year picker, `<` / `>` step navigation (`1 day` / `1 week` / `1 year`), zero-filled intervals with **Week-of-month** labels and full bar x-axis labels, and floating tooltips with `~JMD` cost per bar.
- **Live cost estimates:** Shows **3-decimal `kWh`** precision alongside an estimated `~JMD` total for the selected period and a `~JMD XX.XX/kWh` rate pill derived from your last bill (with tooltip breakdown).
- **Cycle budget tracking:** Shows current cycle estimated JMD cost and kWh against your configured monthly budget (or an auto-sized budget rounded up from your last bill, falling back to `JMD 10,000.00`) with a **Projected Bill** marker.
- **Meter health timeline & details:** Compact status strip showing the latest check result, duration, and recent status dots — expands into a full check history timeline where each check opens a **details modal** with duration and hourly readings bar chart.
- **Manual meter checks:** **Check Meter Status** button runs on demand only (never on a timer), checks whether a request is already in progress, and shows a confirmation popup when submitted.
- **Bill Quick View (PDF & Image):** Expandable list of the last 12 bills with direct **PDF** / **Image** links plus a **Quick View** modal (defaulting to **Image** with a built-in same-origin **PDF** viewer).
- **Smart token management:** Automatically refreshes and persists tokens.
- **Zero-clutter updates:** Card preserves scroll positions, smoothly animates drawers and chart transitions, and skips unnecessary re-renders on unrelated Home Assistant state changes.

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

## Services
- `myjps.get_usage_history` — Live on-demand usage queries (`Hourly` | `Daily` | `Weekly` | `Monthly`) used by the chart and available in automations/Developer Tools.
- `myjps.get_meter_status_details` — Fetches full details and hourly readings for a past meter status check.
- `myjps.mark_notification_read` — Marks a MyJPS notification as read.
- `myjps.refresh` — Manually refreshes all MyJPS sensors immediately.
- `myjps.get_solar_config` — Returns the configured optional solar entity IDs for the combined card.
- `myjps.get_solar_backfill` — Returns persisted one-time daily & monthly solar backfill totals.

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
