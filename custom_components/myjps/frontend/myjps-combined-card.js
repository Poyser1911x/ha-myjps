/**
 * MyJPS Combined Property Energy Card (v2.6.4)
 *
 * Stacks all discovered JPS accounts + an optional whole-property Solar
 * energy sensor (from Home Assistant Long-Term Statistics — zero extra
 * solar cloud API calls).
 */

const ACCOUNT_PALETTE = [
  ["var(--mj-accent-2, #4e9cff)", "var(--mj-accent-2, #4e9cff)"],
  ["var(--mj-accent-1, #3cd2a5)", "var(--mj-accent-1, #3cd2a5)"],
  ["#a78bfa", "#7c3aed"],
  ["#fb7185", "#e11d48"],
  ["#f59e0b", "#d97706"],
];

class MyJPSCombinedCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._accounts = [];
    this._solarConfig = null;
    this._interval = "Daily";
    this._date = this._todayIso();
    this._lastTodayIso = this._date;
    this._loading = false;
    this._lastFetchKey = "";
    this._series = null; // { labels, tooltipLabels, perAccount: [[...]], solar: [...] }
    this._backfill = null; // { daily: { "YYYY-MM-DD": kwh }, monthly: { "YYYY-MM": kwh } }
    this._backfillLoaded = false;
    this._ivMenuOpen = false;
    this._exportMenuOpen = false;
    this._rangeOpen = false;
    this._customStart = "";
    this._customEnd = "";
    this._rangeNote = "";
    this._rolloverTimer = null;
    this._onVis = null;
  }

  connectedCallback() {
    this._checkDayRollover();
    if (!this._rolloverTimer) {
      this._rolloverTimer = setInterval(() => this._checkDayRollover(), 60000);
    }
    if (!this._onVis) {
      this._onVis = () => {
        if (!document.hidden) this._checkDayRollover();
      };
      document.addEventListener("visibilitychange", this._onVis);
    }
    this._render();
    this._refreshData();
  }

  disconnectedCallback() {
    if (this._rolloverTimer) {
      clearInterval(this._rolloverTimer);
      this._rolloverTimer = null;
    }
    if (this._onVis) {
      document.removeEventListener("visibilitychange", this._onVis);
      this._onVis = null;
    }
  }

  set accounts(list) {
    const prevKey = (this._accounts || []).map((a) => a.accountNumber).join(",");
    this._accounts = list || [];
    const nextKey = this._accounts.map((a) => a.accountNumber).join(",");
    if (prevKey !== nextKey) {
      this._lastFetchKey = "";
      this._render();
      this._refreshData();
    }
  }

  set solarConfig(cfg) {
    const prev = JSON.stringify(this._solarConfig || {});
    this._solarConfig = cfg || null;
    if (prev !== JSON.stringify(this._solarConfig || {})) {
      this._lastFetchKey = "";
      this._render();
      this._refreshData();
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (this._checkDayRollover()) return;
    if (!this._series && !this._loading && this._accounts.length && this._solarConfig?.solar_energy_entity) {
      this._refreshData();
    } else if (this.shadowRoot?.getElementById("kpiGrid")) {
      this._updateSummaryOnly();
    }
  }

  _todayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  _checkDayRollover() {
    const nowToday = this._todayIso();
    if (nowToday === this._lastTodayIso) return false;
    const wasToday = this._date === this._lastTodayIso;
    this._lastTodayIso = nowToday;
    if (wasToday) {
      this._date = nowToday;
      this._lastFetchKey = "";
      this._refreshData();
      return true;
    }
    return false;
  }

  _esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  _fmtDateShort(iso) {
    if (!iso) return "";
    const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  _fmtDate(iso) {
    if (!iso) return "";
    const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  _fmtHour(h) {
    const ampm = h >= 12 ? "PM" : "AM";
    const hr = h % 12 || 12;
    return `${hr} ${ampm}`;
  }

  _fmtMoney(val, approx = false) {
    const n = Number(val);
    if (!Number.isFinite(n)) return "—";
    return `${approx ? "~" : ""}JMD ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  _mondayIso(iso) {
    const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return d.toISOString().slice(0, 10);
  }

  _shiftDate(delta) {
    if (this._customStart && this._customEnd && (this._interval === "Daily" || this._interval === "Weekly")) {
      const spanDays = Math.max(
        1,
        Math.round((new Date(`${this._customEnd}T12:00:00`) - new Date(`${this._customStart}T12:00:00`)) / 86400000)
      );
      const step = this._interval === "Weekly" ? delta * 7 : delta;
      const s = new Date(`${this._customStart}T12:00:00`);
      const e = new Date(`${this._customEnd}T12:00:00`);
      s.setDate(s.getDate() + step);
      e.setDate(e.getDate() + step);
      if (spanDays >= 1) {
        this._customStart = s.toISOString().slice(0, 10);
        this._customEnd = e.toISOString().slice(0, 10);
        this._date = this._customEnd;
        this._lastFetchKey = "";
        this._refreshData();
        return;
      }
    }
    const d = new Date(`${this._date}T12:00:00`);
    if (this._interval === "Hourly" || this._interval === "Daily") d.setDate(d.getDate() + delta);
    else if (this._interval === "Weekly") d.setDate(d.getDate() + delta * 7);
    else d.setFullYear(d.getFullYear() + delta);
    this._date = d.toISOString().slice(0, 10);
    this._lastFetchKey = "";
    this._refreshData();
  }

  _dateRange() {
    if (this._customStart && this._customEnd && (this._interval === "Daily" || this._interval === "Weekly")) {
      return [this._customStart, this._customEnd];
    }
    const end = new Date(`${this._date}T12:00:00`);
    const start = new Date(end);
    if (this._interval === "Hourly") return [this._date, this._date];
    if (this._interval === "Daily") {
      start.setDate(start.getDate() - 10);
      return [start.toISOString().slice(0, 10), this._date];
    }
    if (this._interval === "Weekly") {
      start.setDate(start.getDate() - 56);
      return [start.toISOString().slice(0, 10), this._date];
    }
    const yr = this._date.slice(0, 4);
    return [`${yr}-01-01`, `${yr}-12-31`];
  }

  _dateLabel() {
    if (this._interval === "Monthly") return `Jan – Dec ${this._date.slice(0, 4)}`;
    if (this._interval === "Daily" || this._interval === "Weekly") {
      const [s, e] = this._dateRange();
      if (s.slice(0, 4) !== e.slice(0, 4)) {
        return `${this._fmtDateShort(s)}, ${s.slice(0, 4)} – ${this._fmtDateShort(e)}, ${e.slice(0, 4)}`;
      }
      return `${this._fmtDateShort(s)} – ${this._fmtDateShort(e)}`;
    }
    return this._fmtDate(this._date);
  }

  _buildBuckets() {
    const [startIso, endIso] = this._dateRange();
    if (this._interval === "Hourly") {
      return Array.from({ length: 24 }, (_, h) => ({
        key: `${this._date}T${String(h).padStart(2, "0")}`,
        label: this._fmtHour(h),
        tip: `${this._fmtDate(this._date)} · ${this._fmtHour(h)}`,
      }));
    }
    if (this._interval === "Daily") {
      const out = [];
      const cur = new Date(`${startIso}T12:00:00`);
      const end = new Date(`${endIso}T12:00:00`);
      while (cur <= end) {
        const iso = cur.toISOString().slice(0, 10);
        out.push({ key: iso, label: this._fmtDateShort(iso), tip: this._fmtDate(iso) });
        cur.setDate(cur.getDate() + 1);
      }
      return out;
    }
    if (this._interval === "Weekly") {
      const startMon = new Date(`${this._mondayIso(startIso)}T12:00:00`);
      const endMon = new Date(`${this._mondayIso(endIso)}T12:00:00`);
      const out = [];
      const cur = new Date(startMon);
      while (cur <= endMon && out.length < 16) {
        const monDt = new Date(cur);
        const sunDt = new Date(monDt);
        sunDt.setDate(monDt.getDate() + 6);
        const monIso = monDt.toISOString().slice(0, 10);
        const sunIso = sunDt.toISOString().slice(0, 10);
        const wk = Math.ceil(monDt.getDate() / 7);
        const mon = monDt.toLocaleDateString("en-US", { month: "short" });
        out.push({
          key: monIso,
          label: `${mon} Wk ${wk}`,
          tip: `Week ${wk} · ${this._fmtDateShort(monIso)} – ${this._fmtDateShort(sunIso)}`,
        });
        cur.setDate(cur.getDate() + 7);
      }
      return out;
    }
    const yr = this._date.slice(0, 4);
    return Array.from({ length: 12 }, (_, m) => {
      const mm = String(m + 1).padStart(2, "0");
      const ym = `${yr}-${mm}`;
      const short = new Date(`${ym}-15T12:00:00`).toLocaleDateString("en-US", { month: "short" });
      return { key: ym, label: short, tip: `${short} ${yr}` };
    });
  }

  _entityStateNum(entityId) {
    if (!entityId || !this._hass?.states?.[entityId]) return 0;
    const v = Number(this._hass.states[entityId].state);
    return Number.isFinite(v) ? v : 0;
  }

  _computeSummary() {
    const states = this._hass?.states || {};
    let totalBal = 0;
    let totalCurJmd = 0;
    let totalCurKwh = 0;
    let totalProj = 0;
    let totalBudget = 0;
    let earliestDue = "";
    let rateAmtSum = 0;
    let rateKwhSum = 0;

    for (const a of this._accounts) {
      const p = String(a.prefix || "").replace(/^sensor\./, "");
      const balEnt = states[`sensor.${p}_balance_outstanding`];
      const dueEnt = states[`sensor.${p}_bill_due_date`];
      const curJmdEnt = states[`sensor.${p}_current_period_charges`];
      const curKwhEnt = states[`sensor.${p}_current_period_usage`];
      const projEnt = states[`sensor.${p}_projected_bill`];
      const budEnt = states[`sensor.${p}_monthly_budget`];
      const lastBillKwhEnt = states[`sensor.${p}_last_billed_usage`];
      const curBillEnt = states[`sensor.${p}_current_bill`];

      const bal = Number(balEnt?.state || 0);
      if (Number.isFinite(bal)) totalBal += bal;
      const cj = Number(curJmdEnt?.state || 0);
      if (Number.isFinite(cj)) totalCurJmd += cj;
      const ck = Number(curKwhEnt?.state || 0);
      if (Number.isFinite(ck)) totalCurKwh += ck;
      const pj = Number(projEnt?.state || 0);
      if (Number.isFinite(pj)) totalProj += pj;

      const rawBud = Number(budEnt?.state || 0);
      const lastBillAmt = Number(
        curBillEnt?.state ||
          balEnt?.attributes?.current_charges ||
          balEnt?.attributes?.bill_balance ||
          bal ||
          0
      );
      const lastBillKwh = Number(
        lastBillKwhEnt?.state || balEnt?.attributes?.billed_usage_kwh || 0
      );
      totalBudget += rawBud > 0 ? rawBud : lastBillAmt > 0 ? Math.ceil(lastBillAmt / 5000) * 5000 : 10000;

      if (lastBillAmt > 0 && lastBillKwh >= 0.1) {
        rateAmtSum += lastBillAmt;
        rateKwhSum += lastBillKwh;
      } else if (cj > 0 && ck >= 0.1) {
        rateAmtSum += cj;
        rateKwhSum += ck;
      }

      const due = dueEnt?.state;
      if (due && due !== "unknown" && (!earliestDue || due < earliestDue)) {
        earliestDue = due;
      }
    }

    const blendedRate = rateKwhSum > 0 ? rateAmtSum / rateKwhSum : 0;
    const sc = this._solarConfig || {};
    const solarToday = this._entityStateNum(sc.solar_energy_entity);
    const battSoc = sc.solar_battery_entity ? this._entityStateNum(sc.solar_battery_entity) : null;
    let loadKw = null;
    if (sc.solar_load_entity && states[sc.solar_load_entity]) {
      const ent = states[sc.solar_load_entity];
      const raw = Number(ent.state);
      if (Number.isFinite(raw)) {
        const unit = (ent.attributes?.unit_of_measurement || "").toLowerCase();
        loadKw = unit === "w" ? raw / 1000 : raw;
      }
    }

    return {
      totalBal,
      totalCurJmd,
      totalCurKwh,
      totalProj,
      totalBudget,
      earliestDue,
      blendedRate,
      solarToday,
      battSoc,
      loadKw,
    };
  }

  async _loadBackfill() {
    if (!this._hass?.callWS) return { daily: {}, monthly: {} };
    if (this._backfillLoaded && this._backfill) return this._backfill;
    this._backfillLoaded = true;
    try {
      const resp = await this._hass.callWS({
        type: "call_service",
        domain: "myjps",
        service: "get_solar_backfill",
        service_data: {},
        return_response: true,
      });
      this._backfill = resp?.response || { daily: {}, monthly: {} };
    } catch (_err) {
      this._backfill = { daily: {}, monthly: {} };
    }
    return this._backfill;
  }

  async _fetchSolarStats(startIso, endIso) {
    const entityId = this._solarConfig?.solar_energy_entity;
    const backfill = await this._loadBackfill();
    const map = {};

    // For Hourly, read HA hourly Long-Term Statistics directly.
    if (this._interval === "Hourly") {
      if (entityId && this._hass?.callWS) {
        const startDt = new Date(`${startIso}T00:00:00`);
        const endDt = new Date(`${endIso}T23:59:59`);
        try {
          const res = await this._hass.callWS({
            type: "recorder/statistics_during_period",
            start_time: startDt.toISOString(),
            end_time: endDt.toISOString(),
            statistic_ids: [entityId],
            period: "hour",
            types: ["change"],
          });
          for (const r of res?.[entityId] || []) {
            const ch = Number(r.change);
            if (!Number.isFinite(ch) || ch <= 0) continue;
            const dt = new Date(r.start);
            const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}T${String(dt.getHours()).padStart(2, "0")}`;
            map[key] = (map[key] || 0) + ch;
          }
        } catch (_err) {
          // Ignore unavailable stats.
        }
      }
      return map;
    }

    // For Daily, Weekly, and Monthly, unify ONE daily map:
    // backfill.daily (past days) overlaid with HA live daily stats (always freshest,
    // including today!). This guarantees Weekly and Monthly totals ALWAYS agree.
    const unifiedDaily = {};
    for (const [iso, val] of Object.entries(backfill.daily || {})) {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) unifiedDaily[iso] = n;
    }

    if (entityId && this._hass?.callWS) {
      const startDt = new Date(`${startIso}T00:00:00`);
      const endDt = new Date(`${endIso}T23:59:59`);
      if (this._interval === "Weekly") {
        startDt.setDate(startDt.getDate() - 7);
      }
      try {
        const res = await this._hass.callWS({
          type: "recorder/statistics_during_period",
          start_time: startDt.toISOString(),
          end_time: endDt.toISOString(),
          statistic_ids: [entityId],
          period: "day",
          types: ["change"],
        });
        for (const r of res?.[entityId] || []) {
          const ch = Number(r.change);
          if (!Number.isFinite(ch) || ch <= 0) continue;
          const dt = new Date(r.start);
          const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
          // Always prefer live HA stats for today and any day missing from backfill;
          // keep completed backfilled past days intact so switching sensors (e.g.
          // generation -> consumption) doesn't mix metrics.
          if (iso >= this._todayIso() || !(unifiedDaily[iso] > 0)) {
            unifiedDaily[iso] = ch;
          }
        }
      } catch (_err) {
        // Fall through to backfill data.
      }
    }

    // Always keep today's bar live using the current sensor state so we don't
    // have to wait for the top-of-the-hour recorder statistics flush (0 API cost).
    const todayIso = this._todayIso();
    if (entityId && this._hass?.states?.[entityId]) {
      const liveToday = Number(this._hass.states[entityId].state);
      if (Number.isFinite(liveToday) && liveToday > (unifiedDaily[todayIso] || 0)) {
        unifiedDaily[todayIso] = liveToday;
      }
    }

    if (this._interval === "Daily") {
      return unifiedDaily;
    }

    if (this._interval === "Weekly") {
      for (const [iso, val] of Object.entries(unifiedDaily)) {
        const wk = this._mondayIso(iso);
        map[wk] = (map[wk] || 0) + val;
      }
      return map;
    }

    // Monthly: sum the unified daily map per YYYY-MM, falling back to backfill.monthly
    // only for months that have no daily rows.
    for (const [iso, val] of Object.entries(unifiedDaily)) {
      const ym = iso.slice(0, 7);
      map[ym] = (map[ym] || 0) + val;
    }
    for (const [ym, val] of Object.entries(backfill.monthly || {})) {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0 && (!(map[ym] > 0) || n > map[ym])) {
        map[ym] = n;
      }
    }
    return map;
  }

  async _refreshData() {
    if (!this._hass || !this._accounts.length || !this._solarConfig?.solar_energy_entity) return;
    const [startIso, endIso] = this._dateRange();
    const fetchKey = `${this._interval}|${startIso}|${endIso}|${this._accounts.map((a) => a.accountNumber).join(",")}|${this._solarConfig.solar_energy_entity}`;
    if (fetchKey === this._lastFetchKey && this._series) return;
    this._lastFetchKey = fetchKey;
    this._loading = true;
    this._render();

    const buckets = this._buildBuckets();
    const acctPromises = this._accounts.map(async (acct) => {
      try {
        const resp = await this._hass.callWS({
          type: "call_service",
          domain: "myjps",
          service: "get_usage_history",
          service_data: {
            account_number: acct.accountNumber,
            interval_type: this._interval,
            start_date: startIso,
            end_date: endIso,
          },
          return_response: true,
        });
        const items = resp?.response?.usage || [];
        const map = {};
        for (const it of items) {
          const rd = String(it.readDate || it.intervalStartTime || "");
          if (!rd) continue;
          let key;
          if (this._interval === "Hourly") key = rd.slice(0, 13);
          else if (this._interval === "Daily") key = rd.slice(0, 10);
          else if (this._interval === "Weekly") key = this._mondayIso(rd.slice(0, 10));
          else key = rd.slice(0, 7);
          map[key] = (map[key] || 0) + Number(it.usageValue ?? it.usage ?? 0);
        }
        return buckets.map((b) => map[b.key] || 0);
      } catch (_err) {
        return buckets.map(() => 0);
      }
    });

    const [perAccount, solarMap] = await Promise.all([
      Promise.all(acctPromises),
      this._fetchSolarStats(startIso, endIso),
    ]);

    this._series = {
      buckets,
      perAccount,
      solar: buckets.map((b) => solarMap[b.key] || 0),
    };
    this._loading = false;
    this._render();
  }

  _applyCustomRange(startIso, endIso) {
    this._rangeNote = "";
    if (!startIso) return;
    if (this._interval === "Hourly" || this._interval === "Monthly") {
      this._customStart = "";
      this._customEnd = "";
      this._date = endIso || startIso;
      this._rangeOpen = false;
      this._lastFetchKey = "";
      this._refreshData();
      return;
    }
    let sIso = startIso;
    let eIso = endIso || startIso;
    if (eIso < sIso) [sIso, eIso] = [eIso, sIso];
    const s = new Date(`${sIso}T12:00:00`);
    const e = new Date(`${eIso}T12:00:00`);
    const diffDays = Math.round((e - s) / 86400000);
    const maxDays = this._interval === "Weekly" ? 111 : 30;
    if (diffDays > maxDays) {
      const clamped = new Date(e);
      clamped.setDate(e.getDate() - maxDays);
      sIso = clamped.toISOString().slice(0, 10);
      this._rangeNote = this._interval === "Weekly" ? "Max 16 weeks" : "Max 31 days";
    }
    this._customStart = sIso;
    this._customEnd = eIso;
    this._date = eIso;
    this._rangeOpen = false;
    this._lastFetchKey = "";
    this._refreshData();
  }

  _exportData(format) {
    if (!this._series) return;
    const s = this._computeSummary();
    const { buckets, perAccount, solar } = this._series;
    const [startIso, endIso] = this._dateRange();
    const acctHeaders = this._accounts.map((a) => `${a.title} (JPS kWh)`);
    const headers = [
      "Period",
      ...acctHeaders,
      "Solar Used (kWh)",
      "Total Grid (kWh)",
      "Total Energy (kWh)",
      "Est. Grid Cost (JMD)",
      "Est. Solar Saved (JMD)",
    ];
    const acctTotals = this._accounts.map(() => 0);
    let totSolar = 0;
    let totGrid = 0;
    const rows = buckets.map((b, i) => {
      let rowGrid = 0;
      const acctVals = this._accounts.map((_, aIdx) => {
        const v = Number(perAccount[aIdx]?.[i] || 0);
        acctTotals[aIdx] += v;
        rowGrid += v;
        return v.toFixed(3);
      });
      const sol = Number(solar[i] || 0);
      totSolar += sol;
      totGrid += rowGrid;
      const totAll = rowGrid + sol;
      return [
        b.tip || b.label,
        ...acctVals,
        sol.toFixed(3),
        rowGrid.toFixed(3),
        totAll.toFixed(3),
        (rowGrid * s.blendedRate).toFixed(2),
        (sol * s.blendedRate).toFixed(2),
      ];
    });
    const totalRow = [
      "TOTAL",
      ...acctTotals.map((v) => v.toFixed(3)),
      totSolar.toFixed(3),
      totGrid.toFixed(3),
      (totGrid + totSolar).toFixed(3),
      (totGrid * s.blendedRate).toFixed(2),
      (totSolar * s.blendedRate).toFixed(2),
    ];

    const fname = `myjps-energy-${this._interval.toLowerCase()}-${startIso}-to-${endIso}`;
    let blob;
    let ext;
    if (format === "xls") {
      const escXml = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const th = headers.map((h) => `<th style="background:#1b2845;color:#fff;font-weight:bold;padding:6px 10px;border:1px solid #cbd5e1;">${escXml(h)}</th>`).join("");
      const trs = rows.map((r) => `<tr>${r.map((c, idx) => `<td style="padding:5px 10px;border:1px solid #e2e8f0;${idx > 0 ? "text-align:right;" : ""}">${escXml(c)}</td>`).join("")}</tr>`).join("");
      const tfoot = `<tr>${totalRow.map((c, idx) => `<td style="background:#f1f5f9;font-weight:bold;padding:6px 10px;border:1px solid #cbd5e1;${idx > 0 ? "text-align:right;" : ""}">${escXml(c)}</td>`).join("")}</tr>`;
      const html = `<html><head><meta charset="utf-8" /></head><body><table><thead><tr>${th}</tr></thead><tbody>${trs}</tbody><tfoot>${tfoot}</tfoot></table></body></html>`;
      blob = new Blob([html], { type: "application/vnd.ms-excel;charset=utf-8;" });
      ext = "xls";
    } else {
      const csvCell = (v) => `"${String(v).replace(/"/g, '""')}"`;
      const csv = [headers, ...rows, totalRow].map((r) => r.map(csvCell).join(",")).join("\n");
      blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      ext = "csv";
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fname}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  _updateSummaryOnly() {
    const s = this._computeSummary();
    const glance = this.shadowRoot?.getElementById("solarGlance");
    if (glance) {
      glance.innerHTML = this._buildGlanceHtml(s);
    }
  }

  _buildGlanceHtml(s) {
    return `
      <span class="sg-tag">Whole Property · Solar</span>
      <span class="sg-pill"><span class="dot solar"></span>Solar Used Today: <strong>${s.solarToday.toFixed(2)} kWh</strong></span>
      ${s.battSoc !== null ? `<span class="sg-pill"><span class="dot batt"></span>Battery: <strong>${Math.round(s.battSoc)}%</strong></span>` : ""}
      ${s.loadKw !== null ? `<span class="sg-pill"><span class="dot load"></span>Load: <strong>${s.loadKw.toFixed(2)} kW</strong></span>` : ""}
    `;
  }

  _render() {
    if (!this.shadowRoot || !this._solarConfig?.solar_energy_entity || !this._accounts.length) {
      if (this.shadowRoot) this.shadowRoot.innerHTML = "";
      return;
    }

    const s = this._computeSummary();
    const ds = this._series;
    const buckets = ds?.buckets || this._buildBuckets();
    const perAccount = ds?.perAccount || this._accounts.map(() => buckets.map(() => 0));
    const solarVals = ds?.solar || buckets.map(() => 0);

    let totalGrid = 0;
    for (const arr of perAccount) {
      for (const v of arr) totalGrid += v;
    }
    const totalSolar = solarVals.reduce((a, b) => a + b, 0);
    const totalAll = totalGrid + totalSolar;
    const solarPct = totalAll > 0 ? (totalSolar / totalAll) * 100 : 0;
    const savings = totalSolar * s.blendedRate;

    const savingsLabel =
      this._interval === "Hourly"
        ? "Solar Savings (Day)"
        : this._interval === "Daily"
        ? `Solar Savings (${buckets.length} Days)`
        : this._interval === "Weekly"
        ? `Solar Savings (${buckets.length} Weeks)`
        : `Solar Savings (${this._date.slice(0, 4)})`;

    const w = 1000;
    const h = 210;
    const padTop = 18;
    const padBot = 2;
    const gap = buckets.length > 16 ? 12 : 34;
    const bw = (w - gap * (buckets.length - 1)) / buckets.length;

    const maxTotal =
      Math.max(
        ...buckets.map((_, i) => perAccount.reduce((sum, a) => sum + (a[i] || 0), 0) + (solarVals[i] || 0)),
        0.1
      ) * 1.12;

    const grads = this._accounts
      .map((_, aIdx) => {
        const [c1, c2] = ACCOUNT_PALETTE[aIdx % ACCOUNT_PALETTE.length];
        return `<linearGradient id="cgAcct${aIdx}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${c1}" /><stop offset="100%" stop-color="${c2}" stop-opacity="0.72" /></linearGradient>`;
      })
      .join("");

    const gridLines = [0.25, 0.5, 0.75, 1]
      .map((f) => {
        const y = h - padBot - f * (h - padTop - padBot);
        return `<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="rgba(148,163,184,0.2)" stroke-width="1" />`;
      })
      .join("");

    const bars = buckets
      .map((_, i) => {
        const x = i * (bw + gap);
        let curY = h - padBot;
        const segs = [];
        for (let aIdx = 0; aIdx < this._accounts.length; aIdx += 1) {
          const val = perAccount[aIdx]?.[i] || 0;
          if (val <= 0) continue;
          const sh = Math.max(1.5, (val / maxTotal) * (h - padTop - padBot));
          curY -= sh;
          segs.push(`<rect class="seg" x="${x.toFixed(1)}" y="${curY.toFixed(1)}" width="${bw.toFixed(1)}" height="${sh.toFixed(1)}" rx="0" fill="url(#cgAcct${aIdx})" />`);
        }
        const sol = solarVals[i] || 0;
        if (sol > 0) {
          const sh = Math.max(1.5, (sol / maxTotal) * (h - padTop - padBot));
          curY -= sh;
          segs.push(`<rect class="seg" x="${x.toFixed(1)}" y="${curY.toFixed(1)}" width="${bw.toFixed(1)}" height="${sh.toFixed(1)}" rx="0" fill="url(#cgSolar)" />`);
        }
        if (!segs.length) {
          segs.push(`<rect x="${x.toFixed(1)}" y="${(h - padBot - 2).toFixed(1)}" width="${bw.toFixed(1)}" height="2" rx="0" fill="rgba(148,163,184,0.22)" />`);
        }
        const delay = Math.min(i * 22, 360);
        return `<g class="bar-col" data-idx="${i}" style="animation-delay:${delay}ms"><rect x="${Math.max(0, x - gap / 2).toFixed(1)}" y="0" width="${(bw + gap).toFixed(1)}" height="${h}" fill="transparent" />${segs.join("")}</g>`;
      })
      .join("");

    const showIdx =
      this._interval === "Hourly"
        ? [0, 6, 12, 18, 23]
        : buckets.length > 14
        ? buckets.map((_, i) => i).filter((i) => i === 0 || i === buckets.length - 1 || i % Math.ceil(buckets.length / 10) === 0)
        : buckets.map((_, i) => i);
    const axisHtml = showIdx
      .map((i) => {
        const pct = (((i * (bw + gap) + bw / 2) / w) * 100).toFixed(2);
        return `<span style="left:${pct}%">${this._esc(buckets[i]?.label || "")}</span>`;
      })
      .join("");

    const legendAccts = this._accounts
      .map((a, aIdx) => {
        const [c1, c2] = ACCOUNT_PALETTE[aIdx % ACCOUNT_PALETTE.length];
        return `<span class="leg-item"><span class="swatch" style="background:linear-gradient(180deg,${c1},${c2})"></span>${this._esc(a.title)} (JPS)</span>`;
      })
      .join("");

    const projPct = s.totalBudget > 0 ? ((s.totalProj / s.totalBudget) * 100).toFixed(1) : "0.0";
    const stepUnit = this._interval === "Monthly" ? "year" : this._interval === "Weekly" ? "week" : "day";

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; margin-bottom: 24px; }
        * { box-sizing: border-box; }
        .card {
          background: var(--card-background-color, #ffffff);
          border: 1px solid var(--divider-color, rgba(27,40,69,0.12));
          border-radius: 22px;
          padding: 22px 24px 20px;
          box-shadow: 0 12px 34px rgba(0, 0, 0, 0.08);
          color: var(--primary-text-color);
        }
        .head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px; margin-bottom: 18px; }
        .title { font-size: 1.15rem; font-weight: 800; letter-spacing: -0.02em; }
        .sub { font-size: 0.8rem; color: var(--secondary-text-color); margin-top: 2px; }
        .solar-glance {
          display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
          padding: 7px 12px; border-radius: 14px;
          background: rgba(22, 163, 74, 0.08);
          border: 1px solid rgba(22, 163, 74, 0.24);
        }
        .sg-tag { font-size: 0.66rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: #16a34a; padding-right: 6px; border-right: 1px solid rgba(22,163,74,0.28); }
        .sg-pill { display: inline-flex; align-items: center; gap: 5px; font-size: 0.78rem; font-weight: 600; font-variant-numeric: tabular-nums; padding: 2px 6px; }
        .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
        .dot.solar { background: #22c55e; }
        .dot.batt { background: #0ea5e9; }
        .dot.load { background: #f5b700; }

        .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-bottom: 18px; }
        .kpi { background: rgba(148,163,184,0.07); border: 1px solid var(--divider-color, rgba(148,163,184,0.18)); border-radius: 14px; padding: 13px 16px; }
        .kpi.solar-kpi { background: rgba(22, 163, 74, 0.07); border-color: rgba(22, 163, 74, 0.26); }
        .kpi.solar-kpi .val { color: #16a34a; }
        .lbl { font-size: 0.69rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--secondary-text-color); margin-bottom: 5px; }
        .val { font-size: 1.28rem; font-weight: 800; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
        .hint { font-size: 0.76rem; color: var(--secondary-text-color); margin-top: 3px; font-variant-numeric: tabular-nums; }

        .chart-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 10px; }
        .legend { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; font-size: 0.78rem; font-weight: 600; color: var(--secondary-text-color); }
        .leg-item { display: inline-flex; align-items: center; gap: 6px; }
        .swatch { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
        .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
        .iv-wrap { position: relative; }
        .iv-trigger {
          display: inline-flex; align-items: center; gap: 7px;
          border: 1px solid var(--divider-color, rgba(148,163,184,0.28));
          background: rgba(148,163,184,0.1);
          border-radius: 999px;
          padding: 6px 12px 6px 14px;
          font-size: 0.8rem; font-weight: 600; color: var(--primary-text-color);
          font-family: inherit; cursor: pointer;
          transition: border-color 0.16s ease, background 0.16s ease;
        }
        .iv-trigger:hover { border-color: var(--mj-accent-2, rgba(78,156,255,0.45)); background: rgba(148,163,184,0.16); }
        .iv-menu {
          position: absolute; right: 0; top: calc(100% + 6px); z-index: 40;
          min-width: 132px; padding: 5px;
          background: var(--card-background-color, #ffffff);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.24));
          border-radius: 12px;
          box-shadow: 0 14px 32px rgba(0, 0, 0, 0.22);
        }
        .iv-menu[hidden] { display: none; }
        .iv-opt {
          width: 100%; display: flex; align-items: center; justify-content: space-between;
          padding: 7px 10px; border: none; border-radius: 8px;
          background: transparent; color: var(--primary-text-color);
          font-size: 0.8rem; font-weight: 600; font-family: inherit;
          cursor: pointer; text-align: left;
        }
        .iv-opt:hover { background: rgba(148,163,184,0.14); }
        .iv-opt.active { background: var(--mj-ok-bg, rgba(60,210,165,0.14)); color: var(--primary-text-color); }
        @keyframes barRise {
          from { opacity: 0; transform: scaleY(0.15); }
          to { opacity: 1; transform: scaleY(1); }
        }
        .date-pill {
          display: inline-flex; align-items: center; gap: 4px;
          border: 1px solid var(--divider-color, rgba(148,163,184,0.28));
          background: rgba(148,163,184,0.1);
          border-radius: 999px; padding: 3px 6px;
          font-size: 0.8rem; font-weight: 600;
          font-variant-numeric: tabular-nums;
        }
        .date-lbl { padding: 0 8px; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; background: transparent; border: none; color: inherit; font-family: inherit; font-size: inherit; font-weight: inherit; cursor: pointer; }
        .date-lbl:hover { opacity: 0.8; }
        .range-wrap, .export-wrap { position: relative; }
        .range-pop {
          position: absolute; right: 0; top: calc(100% + 8px); z-index: 45;
          width: 274px; padding: 14px;
          background: var(--card-background-color, #ffffff);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.26));
          border-radius: 14px;
          box-shadow: 0 18px 40px rgba(0, 0, 0, 0.24);
        }
        .range-pop[hidden] { display: none; }
        .rp-title { font-size: 0.78rem; font-weight: 700; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; }
        .rp-limit { font-size: 0.68rem; font-weight: 600; color: var(--secondary-text-color); }
        .rp-presets { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
        .rp-chip {
          border: 1px solid var(--divider-color, rgba(148,163,184,0.25));
          background: rgba(148,163,184,0.08);
          color: var(--primary-text-color);
          border-radius: 999px; padding: 4px 10px;
          font-size: 0.72rem; font-weight: 600; cursor: pointer; font-family: inherit;
        }
        .rp-chip:hover { background: rgba(148,163,184,0.18); }
        .rp-row { display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px; }
        .rp-row label { font-size: 0.7rem; font-weight: 700; color: var(--secondary-text-color); text-transform: uppercase; letter-spacing: 0.04em; }
        .rp-row input[type="date"] {
          width: 100%; padding: 6px 9px; border-radius: 8px;
          border: 1px solid var(--divider-color, rgba(148,163,184,0.28));
          background: rgba(148,163,184,0.06); color: var(--primary-text-color);
          font-family: inherit; font-size: 0.8rem;
        }
        .rp-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px; }
        .rp-btn {
          padding: 6px 12px; border-radius: 8px; font-size: 0.76rem; font-weight: 700;
          border: 1px solid var(--divider-color, rgba(148,163,184,0.28));
          background: rgba(148,163,184,0.1); color: var(--primary-text-color);
          cursor: pointer; font-family: inherit;
        }
        .rp-btn.primary { background: var(--mj-accent-2, #00aeef); color: #fff; border-color: transparent; }
        .nav-btn {
          width: 26px; height: 26px; border-radius: 50%; border: none;
          background: transparent; color: var(--primary-text-color);
          cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
          transition: background 0.14s ease, transform 0.1s ease;
        }
        .nav-btn:hover { background: rgba(148,163,184,0.22); }
        .nav-btn:active { transform: scale(0.92); }

        .chart-box { position: relative; background: rgba(148,163,184,0.06); border: 1px solid var(--divider-color, rgba(148,163,184,0.16)); border-radius: 14px; padding: 18px 16px 12px; }
        .chart-svg { width: 100%; height: 215px; display: block; overflow: visible; }
        .bar-col {
          cursor: pointer;
          transform-box: fill-box;
          transform-origin: center bottom;
          animation: barRise 0.42s cubic-bezier(0.22, 1, 0.36, 1) both;
          transition: opacity 0.16s ease, filter 0.16s ease;
        }
        .chart-svg:hover .bar-col:not(:hover) { opacity: 0.46; }
        .bar-col:hover .seg { filter: brightness(1.08); }
        .axis { position: relative; height: 18px; margin-top: 8px; font-size: 0.68rem; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
        .axis span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
        .loading { text-align: center; padding: 80px 0; font-size: 0.85rem; color: var(--secondary-text-color); }

        .tooltip {
          position: absolute; top: 10px; left: 50%; transform: translateX(-50%);
          background: rgba(15, 23, 34, 0.95); color: #f1f5f9;
          border: 1px solid rgba(34, 197, 94, 0.42);
          border-radius: 11px; padding: 10px 13px;
          font-size: 0.76rem; box-shadow: 0 12px 28px rgba(0,0,0,0.34);
          min-width: 235px; pointer-events: none; z-index: 5;
          white-space: nowrap;
        }
        .tooltip[hidden] { display: none; }
        .tt-head { font-weight: 700; color: #94a3b8; margin-bottom: 6px; font-size: 0.72rem; }
        .tt-row { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 2px 0; font-variant-numeric: tabular-nums; }
        .tt-lbl { display: inline-flex; align-items: center; gap: 6px; }
        .tt-total { border-top: 1px solid rgba(148,163,184,0.22); margin-top: 5px; padding-top: 5px; font-weight: 800; color: #fff; }
        .tt-cost { color: #ffd100; font-weight: 700; }
        .tt-saved { color: #4ade80; font-weight: 700; }

        @media (max-width: 960px) {
          .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 560px) {
          .card { padding: 16px; }
          .kpi-grid { grid-template-columns: 1fr; }
        }
      </style>

      <div class="card">
        <div class="head">
          <div>
            <div class="title">Combined Property Energy</div>
            <div class="sub">${this._accounts.map((a) => `${this._esc(a.title)} (${this._esc(a.accountNumber)})`).join(" + ")}</div>
          </div>
          <div class="solar-glance" id="solarGlance">${this._buildGlanceHtml(s)}</div>
        </div>

        <div class="kpi-grid" id="kpiGrid">
          <div class="kpi">
            <div class="lbl">Combined Balance Due</div>
            <div class="val">${this._fmtMoney(s.totalBal)}</div>
            <div class="hint">${s.earliestDue ? `Next due ${this._fmtDate(s.earliestDue)}` : "No due date"}</div>
          </div>
          <div class="kpi">
            <div class="lbl">Combined Current Cycle</div>
            <div class="val">${this._fmtMoney(s.totalCurJmd)}</div>
            <div class="hint">${s.totalCurKwh.toFixed(3)} kWh across ${this._accounts.length} meter${this._accounts.length === 1 ? "" : "s"}</div>
          </div>
          <div class="kpi">
            <div class="lbl">Combined Projected Bill</div>
            <div class="val">${this._fmtMoney(s.totalProj)}</div>
            <div class="hint">${projPct}% of ${this._fmtMoney(s.totalBudget)} budget</div>
          </div>
          <div class="kpi solar-kpi">
            <div class="lbl">${savingsLabel}</div>
            <div class="val">${s.blendedRate > 0 ? this._fmtMoney(savings, true) : "—"}</div>
            <div class="hint">${totalSolar.toFixed(3)} kWh · ${solarPct.toFixed(1)}% of total energy</div>
          </div>
        </div>

        <div class="chart-head">
          <div class="legend">
            ${legendAccts}
            <span class="leg-item"><span class="swatch" style="background:linear-gradient(180deg,#22c55e,#15803d)"></span>Solar Used (Whole Property)</span>
            <span style="font-weight:500;">· Grid: <strong style="color:var(--primary-text-color)">${totalGrid.toFixed(3)} kWh</strong> · Solar Used: <strong style="color:#16a34a">${totalSolar.toFixed(3)} kWh</strong></span>
          </div>
          <div class="controls">
            <div class="iv-wrap">
              <button class="iv-trigger" id="ivTrigger" type="button" aria-haspopup="listbox">
                <span>${this._interval}</span>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.75"><path d="m6 9 6 6 6-6"/></svg>
              </button>
              <div class="iv-menu" id="ivMenu" hidden>
                ${["Hourly", "Daily", "Weekly", "Monthly"]
                  .map((opt) => `<button class="iv-opt ${this._interval === opt ? "active" : ""}" data-iv="${opt}" type="button"><span>${opt}</span>${this._interval === opt ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>` : ""}</button>`)
                  .join("")}
              </div>
            </div>
            <div class="range-wrap">
              <div class="date-pill">
                <button class="nav-btn" id="btnPrev" title="Previous ${stepUnit}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg></button>
                <button class="date-lbl" id="dateTrigger" type="button" title="Select custom date range">${this._dateLabel()}<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.7"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg></button>
                <button class="nav-btn" id="btnNext" title="Next ${stepUnit}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></button>
              </div>
              <div class="range-pop" id="rangePop" ${this._rangeOpen ? "" : "hidden"}>
                <div class="rp-title">
                  <span>Select Range</span>
                  <span class="rp-limit">${this._interval === "Weekly" ? "Max 16 wks" : this._interval === "Daily" ? "Max 31 days" : this._interval === "Hourly" ? "Single day" : "Full year"}</span>
                </div>
                ${this._interval === "Daily" || this._interval === "Weekly" ? `
                <div class="rp-presets">
                  ${this._interval === "Daily"
                    ? `<button class="rp-chip" data-days="6" type="button">Last 7d</button><button class="rp-chip" data-days="13" type="button">Last 14d</button><button class="rp-chip" data-days="30" type="button">Last 31d</button><button class="rp-chip" data-preset="month" type="button">This Month</button>`
                    : `<button class="rp-chip" data-days="27" type="button">Last 4w</button><button class="rp-chip" data-days="55" type="button">Last 8w</button><button class="rp-chip" data-days="83" type="button">Last 12w</button><button class="rp-chip" data-days="111" type="button">Last 16w</button>`}
                </div>` : ""}
                <div class="rp-row">
                  <label for="rpStart">${this._interval === "Hourly" || this._interval === "Monthly" ? "Date" : "Start date"}</label>
                  <input type="date" id="rpStart" value="${this._dateRange()[0]}" />
                </div>
                ${this._interval === "Daily" || this._interval === "Weekly" ? `
                <div class="rp-row">
                  <label for="rpEnd">End date</label>
                  <input type="date" id="rpEnd" value="${this._dateRange()[1]}" />
                </div>` : ""}
                <div class="rp-actions">
                  <button class="rp-btn" id="rpReset" type="button">Reset</button>
                  <button class="rp-btn primary" id="rpApply" type="button">Apply</button>
                </div>
              </div>
            </div>
            <div class="export-wrap">
              <button class="iv-trigger" id="exportTrigger" type="button" title="Export visible readings">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
                <span>Export</span>
              </button>
              <div class="iv-menu" id="exportMenu" ${this._exportMenuOpen ? "" : "hidden"}>
                <button class="iv-opt" data-fmt="csv" type="button"><span>CSV (.csv)</span></button>
                <button class="iv-opt" data-fmt="xls" type="button"><span>Excel (.xls)</span></button>
              </div>
            </div>
          </div>
        </div>

        <div class="chart-box">
          ${this._loading
            ? `<div class="loading">Loading combined JPS &amp; Solar readings…</div>`
            : `<svg class="chart-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
                 <defs>${grads}<linearGradient id="cgSolar" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#22c55e" /><stop offset="100%" stop-color="#15803d" /></linearGradient></defs>
                 ${gridLines}
                 ${bars}
               </svg>
               <div class="axis">${axisHtml}</div>
               <div class="tooltip" id="tt" hidden></div>`
          }
        </div>
      </div>
    `;

    const ivTrigger = this.shadowRoot.getElementById("ivTrigger");
    const ivMenu = this.shadowRoot.getElementById("ivMenu");
    if (ivTrigger && ivMenu) {
      ivTrigger.addEventListener("click", (e) => {
        e.stopPropagation();
        this._ivMenuOpen = !this._ivMenuOpen;
        ivMenu.hidden = !this._ivMenuOpen;
      });
      ivMenu.querySelectorAll(".iv-opt").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const nextIv = btn.dataset.iv;
          this._ivMenuOpen = false;
          ivMenu.hidden = true;
          if (nextIv && nextIv !== this._interval) {
            this._interval = nextIv;
            this._customStart = "";
            this._customEnd = "";
            this._rangeOpen = false;
            this._lastFetchKey = "";
            this._refreshData();
          }
        });
      });
    }
    const dateTrigger = this.shadowRoot.getElementById("dateTrigger");
    const rangePop = this.shadowRoot.getElementById("rangePop");
    if (dateTrigger && rangePop) {
      dateTrigger.addEventListener("click", (e) => {
        e.stopPropagation();
        this._rangeOpen = !this._rangeOpen;
        this._ivMenuOpen = false;
        this._exportMenuOpen = false;
        rangePop.hidden = !this._rangeOpen;
        if (ivMenu) ivMenu.hidden = true;
        const em = this.shadowRoot.getElementById("exportMenu");
        if (em) em.hidden = true;
      });
      rangePop.addEventListener("click", (e) => e.stopPropagation());
      rangePop.querySelectorAll(".rp-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
          const todayIso = this._todayIso();
          if (chip.dataset.preset === "month") {
            this._applyCustomRange(`${todayIso.slice(0, 7)}-01`, todayIso);
            return;
          }
          const days = Number(chip.dataset.days || 10);
          const s = new Date(`${todayIso}T12:00:00`);
          s.setDate(s.getDate() - days);
          this._applyCustomRange(s.toISOString().slice(0, 10), todayIso);
        });
      });
      const rpApply = this.shadowRoot.getElementById("rpApply");
      if (rpApply) {
        rpApply.addEventListener("click", () => {
          const sVal = this.shadowRoot.getElementById("rpStart")?.value;
          const eVal = this.shadowRoot.getElementById("rpEnd")?.value;
          this._applyCustomRange(sVal, eVal);
        });
      }
      const rpReset = this.shadowRoot.getElementById("rpReset");
      if (rpReset) {
        rpReset.addEventListener("click", () => {
          this._customStart = "";
          this._customEnd = "";
          this._date = this._todayIso();
          this._rangeOpen = false;
          this._lastFetchKey = "";
          this._refreshData();
        });
      }
    }
    const exportTrigger = this.shadowRoot.getElementById("exportTrigger");
    const exportMenu = this.shadowRoot.getElementById("exportMenu");
    if (exportTrigger && exportMenu) {
      exportTrigger.addEventListener("click", (e) => {
        e.stopPropagation();
        this._exportMenuOpen = !this._exportMenuOpen;
        this._ivMenuOpen = false;
        this._rangeOpen = false;
        exportMenu.hidden = !this._exportMenuOpen;
        if (ivMenu) ivMenu.hidden = true;
        if (rangePop) rangePop.hidden = true;
      });
      exportMenu.querySelectorAll(".iv-opt").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this._exportMenuOpen = false;
          exportMenu.hidden = true;
          this._exportData(btn.dataset.fmt);
        });
      });
    }
    this.shadowRoot.addEventListener("click", () => {
      if (this._ivMenuOpen || this._exportMenuOpen || this._rangeOpen) {
        this._ivMenuOpen = false;
        this._exportMenuOpen = false;
        this._rangeOpen = false;
        if (ivMenu) ivMenu.hidden = true;
        if (exportMenu) exportMenu.hidden = true;
        if (rangePop) rangePop.hidden = true;
      }
    });
    const prev = this.shadowRoot.getElementById("btnPrev");
    const next = this.shadowRoot.getElementById("btnNext");
    if (prev) prev.addEventListener("click", () => this._shiftDate(-1));
    if (next) next.addEventListener("click", () => this._shiftDate(1));

    const tt = this.shadowRoot.getElementById("tt");
    if (tt && !this._loading) {
      this.shadowRoot.querySelectorAll(".bar-col").forEach((col) => {
        col.addEventListener("mouseenter", () => {
          const i = Number(col.dataset.idx);
          const b = buckets[i];
          let gridSum = 0;
          const rows = this._accounts
            .map((a, aIdx) => {
              const v = perAccount[aIdx]?.[i] || 0;
              gridSum += v;
              const [c1, c2] = ACCOUNT_PALETTE[aIdx % ACCOUNT_PALETTE.length];
              return `<div class="tt-row"><span class="tt-lbl"><span class="swatch" style="background:linear-gradient(180deg,${c1},${c2})"></span>${this._esc(a.title)} (JPS)</span><strong>${v.toFixed(3)} kWh</strong></div>`;
            })
            .join("");
          const sol = solarVals[i] || 0;
          const tot = gridSum + sol;
          const pct = (((i * (bw + gap) + bw / 2) / w) * 100).toFixed(2);
          tt.style.left = `${Math.min(Math.max(Number(pct), 16), 80)}%`;
          tt.innerHTML = `
            <div class="tt-head">${this._esc(b?.tip || "")}</div>
            ${rows}
            <div class="tt-row"><span class="tt-lbl"><span class="swatch" style="background:linear-gradient(180deg,#22c55e,#15803d)"></span>Solar Used (Whole Property)</span><strong>${sol.toFixed(3)} kWh</strong></div>
            <div class="tt-row tt-total"><span>Total Energy</span><span>${tot.toFixed(3)} kWh</span></div>
            ${s.blendedRate > 0 ? `<div class="tt-row"><span>Grid Cost</span><span class="tt-cost">${this._fmtMoney(gridSum * s.blendedRate, true)}</span></div><div class="tt-row"><span>Solar Saved</span><span class="tt-saved">${this._fmtMoney(sol * s.blendedRate, true)}</span></div>` : ""}
          `;
          tt.hidden = false;
        });
        col.addEventListener("mouseleave", () => {
          tt.hidden = true;
        });
      });
    }
  }
}

if (!customElements.get("myjps-combined-card")) {
  customElements.define("myjps-combined-card", MyJPSCombinedCard);
}
