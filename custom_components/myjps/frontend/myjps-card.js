/**
 * MyJPS Dashboard Card for Home Assistant (v2.6.5)
 *
 * Self-contained Lovelace custom card (no build step required).
 * - Instant display for cached sensors, bills, monthly history & meter check timeline.
 * - Live on-demand fetch via `myjps.get_usage_history` (SupportsResponse.ONLY)
 *   when switching Hourly / Daily / Weekly / Monthly / Cycle or changing dates.
 */

class MyJPSCard extends HTMLElement {
  setConfig(config) {
    if (!config || !config.account_prefix) {
      throw new Error(
        "Please define 'account_prefix' (e.g. 'sensor.jps_account_100001_200001')"
      );
    }
    this._config = {
      title: config.title || "MyJPS",
      default_budget: Number(config.default_budget) > 0 ? Number(config.default_budget) : 10000,
      show_bills: config.show_bills !== false,
      ...config,
    };
    this._interval = "Hourly";
    this._cycleGranularity = "Days";
    this._cycleOffset = 0;
    this._cycleRawItems = null;
    this._date = this._todayIso();
    this._lastTodayIso = this._date;
    this._rolloverTimer = null;
    this._onVisibilityChange = null;
    this._billsOpen = false;
    this._checksOpen = false;
    this._liveSeries = null;
    this._loading = false;
    this._checking = false;
    this._toast = null;
    this._toastTimer = null;
    this._detailModal = null;
    this._billModal = null;
    this._hasEntered = false;
    this._lastChartAnimKey = "";
    this._animDrawer = "";
    this._closingChecks = false;
    this._closingBills = false;
    this._slideDir = 0;
    this._calOpen = false;
    this._calYear = Number(this._date.slice(0, 4));
    this._calMonth = Number(this._date.slice(5, 7)) - 1;
    this._error = "";
    this._lastFetchKey = "";
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
  }

  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
    this._checkDayRollover();
    if (!this._rolloverTimer) {
      this._rolloverTimer = setInterval(() => this._checkDayRollover(), 60000);
    }
    if (!this._onVisibilityChange) {
      this._onVisibilityChange = () => {
        if (!document.hidden) this._checkDayRollover();
      };
      document.addEventListener("visibilitychange", this._onVisibilityChange);
    }
    if (this._hass) this._render();
  }

  disconnectedCallback() {
    if (this._rolloverTimer) {
      clearInterval(this._rolloverTimer);
      this._rolloverTimer = null;
    }
    if (this._onVisibilityChange) {
      document.removeEventListener("visibilitychange", this._onVisibilityChange);
      this._onVisibilityChange = null;
    }
  }

  _checkDayRollover() {
    const nowToday = this._todayIso();
    if (!this._lastTodayIso) {
      this._lastTodayIso = nowToday;
      return false;
    }
    if (nowToday === this._lastTodayIso) return false;
    const wasOnToday = this._date === this._lastTodayIso;
    this._lastTodayIso = nowToday;
    if (wasOnToday) {
      this._date = nowToday;
      this._calYear = Number(nowToday.slice(0, 4));
      this._calMonth = Number(nowToday.slice(5, 7)) - 1;
      this._lastFetchKey = "";
      if (this._hass) {
        this._refreshLiveChart();
        this._render();
      }
      return true;
    }
    return false;
  }

  set hass(hass) {
    this._hass = hass;
    if (this._checkDayRollover()) return;
    const sig = this._computeSignature();
    if (sig === this._lastSig) return;
    this._render(sig);
  }

  _computeSignature() {
    if (!this._hass || !this._config) return "";
    const suffixes = [
      "service_status",
      "meter_status",
      "balance_outstanding",
      "bill_due_date",
      "current_period_usage",
      "current_period_charges",
      "projected_bill",
      "monthly_budget",
      "latest_hourly_usage",
      "daily_usage",
      "last_billed_usage",
      "latest_bill_pdf",
      "in_outage",
      "check_meter_status",
    ];
    const parts = [
      this._interval,
      this._date,
      this._billsOpen ? "1" : "0",
      this._checksOpen ? "1" : "0",
      this._loading ? "1" : "0",
      this._checking ? "1" : "0",
      this._toast ? `${this._toast.type}|${this._toast.title}|${this._toast.msg}` : "",
      this._detailModal ? `${this._detailModal.loading ? "L" : "D"}|${this._detailModal.requestId}|${this._detailModal.error || ""}` : "",
      this._billModal ? `${this._billModal.date}|${this._billModal.mode}` : "",
      this._calOpen ? `C|${this._calYear}|${this._calMonth}` : "",
      this._error,
      this._lastFetchKey,
      this._liveSeries ? this._liveSeries.length : "null",
    ];
    for (const s of suffixes) {
      const e = this._entity(s);
      const extra =
        s === "meter_status" && e?.attributes
          ? `|${e.attributes.check_in_progress ? "1" : "0"}|${e.attributes.check_service_status || ""}`
          : "";
      parts.push(e ? `${e.state}|${e.last_updated}${extra}` : "-");
    }
    return parts.join("::");
  }

  getCardSize() {
    return 8;
  }

  _todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  _entity(suffix) {
    const p = this._config.account_prefix;
    const prefix =
      p.startsWith("sensor.") ||
        p.startsWith("binary_sensor.") ||
        p.startsWith("button.")
        ? p.split(".").slice(1).join(".")
        : p;
    const domain =
      suffix === "in_outage" || suffix === "over_budget"
        ? "binary_sensor"
        : suffix === "check_meter_status"
          ? "button"
          : "sensor";
    return this._hass?.states?.[`${domain}.${prefix}_${suffix}`] || null;
  }

  _showToast(type, title, msg) {
    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
      this._toastTimer = null;
    }
    this._toast = { type, title, msg };
    this._render();
    this._toastTimer = setTimeout(() => {
      this._toast = null;
      this._render();
    }, 8000);
  }

  _dismissToast() {
    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
      this._toastTimer = null;
    }
    this._toast = null;
    this._render();
  }

  async _openCheckDetails(accountNumber, requestId, requestDate) {
    if (!accountNumber || !requestId || !this._hass) return;
    this._detailModal = { loading: true, requestId, requestDate, data: null, error: "" };
    this._render();
    try {
      const resp = await this._hass.callWS({
        type: "call_service",
        domain: "myjps",
        service: "get_meter_status_details",
        service_data: {
          account_number: accountNumber,
          request_id: requestId,
          ...(requestDate ? { request_date: requestDate } : {}),
        },
        return_response: true,
      });
      const details = resp?.response?.details || resp?.details || null;
      this._detailModal = {
        loading: false,
        requestId,
        requestDate,
        data: details,
        error: details ? "" : "No details returned for this check.",
      };
    } catch (err) {
      this._detailModal = {
        loading: false,
        requestId,
        requestDate,
        data: null,
        error: err?.message || "Could not load meter check details.",
      };
    }
    this._render();
  }

  _closeCheckDetails() {
    this._detailModal = null;
    this._render();
  }

  _openBillModal(dateStr, pdfUrl, imageUrl, mode = "image") {
    const resolvedMode =
      mode === "image" && imageUrl ? "image" : pdfUrl ? "pdf" : "image";
    this._billModal = {
      date: dateStr,
      pdfUrl: pdfUrl || "",
      imageUrl: imageUrl || "",
      mode: resolvedMode,
    };
    this._render();
  }

  _closeBillModal() {
    this._billModal = null;
    this._render();
  }

  _buildCalendarPopoverHtml() {
    if (!this._calOpen) return "";
    const todayIso = this._todayIso();
    const curYr = Number(todayIso.slice(0, 4));
    if (this._interval === "Monthly") {
      const selYr = Number(this._date.slice(0, 4));
      const years = [];
      for (let y = 2019; y <= curYr; y++) years.push(y);
      return `
        <div class="cal-popover" id="calPopover">
          <div class="cal-head">
            <span class="cal-title">Select Year</span>
          </div>
          <div class="cal-year-grid">
            ${years
              .map(
                (y) =>
                  `<button class="cal-day ${y === selYr ? "selected" : ""} ${y === curYr ? "today" : ""}" data-cal-date="${y}-01-01">${y}</button>`
              )
              .join("")}
          </div>
          <div class="cal-foot">
            <button class="cal-quick primary" data-cal-date="${curYr}-01-01">This Year (${curYr})</button>
          </div>
        </div>
      `;
    }
    const monthNames = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ];
    const yr = this._calYear;
    const mo = this._calMonth;
    const firstDay = new Date(yr, mo, 1).getDay();
    const daysInMonth = new Date(yr, mo + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push(`<span class="cal-empty"></span>`);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${yr}-${String(mo + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const isSel = iso === this._date;
      const isToday = iso === todayIso;
      const isFuture = iso > todayIso;
      cells.push(
        `<button class="cal-day ${isSel ? "selected" : ""} ${isToday ? "today" : ""} ${isFuture ? "future" : ""}" data-cal-date="${iso}">${d}</button>`
      );
    }
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    const yestIso = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, "0")}-${String(yest.getDate()).padStart(2, "0")}`;
    return `
      <div class="cal-popover" id="calPopover">
        <div class="cal-head">
          <button class="cal-nav" id="calPrev" title="Previous month">${this._icon("chevLeft", 15)}</button>
          <span class="cal-title">${monthNames[mo]} ${yr}</span>
          <button class="cal-nav" id="calNext" title="Next month">${this._icon("chevRight", 15)}</button>
        </div>
        <div class="cal-dow">
          <span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span>
        </div>
        <div class="cal-grid">${cells.join("")}</div>
        <div class="cal-foot">
          <button class="cal-quick" data-cal-date="${yestIso}">Yesterday</button>
          <button class="cal-quick primary" data-cal-date="${todayIso}">Today</button>
        </div>
      </div>
    `;
  }

  _buildBillModalHtml() {
    if (!this._billModal) return "";
    const { date, pdfUrl, imageUrl, mode } = this._billModal;
    const activeUrl = mode === "pdf" ? pdfUrl : imageUrl;
    const proxyUrl = pdfUrl ? `/api/myjps/bill_pdf?url=${encodeURIComponent(pdfUrl)}` : "";
    const cs = getComputedStyle(this);
    const q = new URLSearchParams({
      url: proxyUrl,
      bg: cs.getPropertyValue("--primary-background-color").trim() || "#0d1117",
      bar: cs.getPropertyValue("--app-header-background-color").trim() || "#161b22",
      text: cs.getPropertyValue("--primary-text-color").trim() || "#e6edf3",
      muted: cs.getPropertyValue("--secondary-text-color").trim() || "#8b9bb0",
      accent: cs.getPropertyValue("--mj-accent-1").trim() || "#3cd2a5",
    });
    const viewerUrl = `/myjps_static/pdf-viewer.html?v=1.9.5&${q.toString()}`;
    return `
      <div class="detail-backdrop" id="billBackdrop">
        <div class="detail-modal bill-viewer-modal" role="dialog" aria-label="Bill Quick View">
          <div class="detail-head">
            <h3>${this._icon("fileText", 16)}Bill — ${this._fmtDate(date)}</h3>
            <div class="bill-modal-actions">
              ${pdfUrl && imageUrl ? `
                <div class="bill-tabs">
                  <button class="bill-tab ${mode === "image" ? "active" : ""}" data-bill-mode="image">Image</button>
                  <button class="bill-tab ${mode === "pdf" ? "active" : ""}" data-bill-mode="pdf">PDF</button>
                </div>` : ""}
              ${activeUrl ? `<a class="detail-close" href="${this._esc(activeUrl)}" target="_blank" rel="noopener">${this._icon("extLink", 13)}Open</a>` : ""}
              <button class="detail-close" id="billClose">${this._icon("x", 14)}Close</button>
            </div>
          </div>
          <div class="bill-viewer-body">
            ${mode === "pdf" && pdfUrl
        ? `<iframe class="bill-iframe" src="${this._esc(viewerUrl)}" title="Bill PDF ${this._esc(date)}"></iframe>`
        : imageUrl
          ? `<img class="bill-img" src="${this._esc(imageUrl)}" alt="Bill Image ${this._esc(date)}" />`
          : `<div class="muted" style="padding:36px;text-align:center;">No preview available for this bill.</div>`
      }
          </div>
        </div>
      </div>
    `;
  }

  _buildDetailModalHtml() {
    if (!this._detailModal) return "";
    const { loading, error, data } = this._detailModal;
    let bodyHtml = "";
    if (loading) {
      bodyHtml = `
        <div style="display:grid;gap:10px;">
          <span class="skel-line" style="width:65%;height:16px"></span>
          <span class="skel-line" style="width:45%;height:12px"></span>
          <div class="chart-skeleton" style="height:140px;margin-top:8px">
            <span class="skel-bar" style="height:30%"></span>
            <span class="skel-bar" style="height:55%"></span>
            <span class="skel-bar" style="height:40%"></span>
            <span class="skel-bar" style="height:85%"></span>
          </div>
        </div>
      `;
    } else if (error) {
      bodyHtml = `<div class="muted" style="padding:18px 0;text-align:center;">${this._esc(error)}</div>`;
    } else if (data) {
      const res = data.requestResult || {};
      const status = res.serviceStatus || data.requestStatus || "—";
      const ok = status.toLowerCase() === "available";
      const usages = Array.isArray(res.usages) ? res.usages : [];
      const sortedUsages = [...usages].sort((a, b) =>
        String(a.timestamp || "").localeCompare(String(b.timestamp || ""))
      );
      const maxVal = Math.max(...sortedUsages.map((u) => Number(u.kwhValue || 0)), 0.05);
      const chartHtml = sortedUsages.length
        ? `<div class="modal-chart-wrap">
            <div class="modal-chart-title">Recent Hourly Readings</div>
            <div class="modal-bars">
              ${sortedUsages
          .map((u, idx) => {
            const val = Number(u.kwhValue || 0);
            const pct = val >= 0.005 ? Math.max(8, (val / maxVal) * 100) : 4;
            const lbl = this._fmtDateTime(u.timestamp);
            const shortHr = u.timestamp ? this._fmtHour(Number(String(u.timestamp).slice(11, 13))) : "";
            return `<div class="modal-bar-col" title="${this._esc(lbl)}: ${val.toFixed(3)} kWh">
                    <div class="modal-bar-val">${val.toFixed(3)}</div>
                    <div class="modal-bar-track">
                      <div class="modal-bar-fill ${val >= 0.005 ? "nz" : ""}" style="height:${pct.toFixed(1)}%;animation-delay:${idx * 55}ms"></div>
                    </div>
                    <div class="modal-bar-lbl">${this._esc(shortHr)}</div>
                  </div>`;
          })
          .join("")}
            </div>
          </div>`
        : `<div class="muted" style="margin-top:12px;">No hourly usage readings included in this check.</div>`;

      const durationStr = this._fmtDuration(data.requestDate, res.completionDate);
      bodyHtml = `
        <div class="detail-top">
          <div>
            <div class="detail-desc">${this._esc(res.description || "Meter status check result")}</div>
            <div class="detail-sub">${this._esc(data.serviceAddress || "")}</div>
          </div>
          <span class="badge ${ok ? "ok" : "warn"}">${this._icon(ok ? "checkCircle" : "wifiOff", 12)}${this._esc(status)}</span>
        </div>
        <div class="detail-grid">
          <div class="detail-item"><span class="lbl">Meter Number</span><strong>${this._esc(data.meterNumber || "—")}</strong></div>
          <div class="detail-item"><span class="lbl">Account</span><strong>${this._esc(data.accountNumber || "—")}</strong></div>
          <div class="detail-item"><span class="lbl">Requested</span><strong>${this._fmtDateTime(data.requestDate)}</strong></div>
          <div class="detail-item"><span class="lbl">Completed</span><strong>${res.completionDate ? this._fmtDateTime(res.completionDate) : "In progress…"}</strong></div>
          <div class="detail-item"><span class="lbl">Time to Complete</span><strong>${durationStr ? this._esc(durationStr) : "In progress…"}</strong></div>
          ${res.voltage != null ? `<div class="detail-item"><span class="lbl">Voltage</span><strong>${this._esc(res.voltage)}</strong></div>` : ""}
        </div>
        ${chartHtml}
      `;
    }
    return `
      <div class="detail-backdrop" id="detailBackdrop">
        <div class="detail-modal" role="dialog" aria-label="Meter Check Details">
          <div class="detail-head">
            <h3>${this._icon("radar", 16)}Meter Check Details</h3>
            <button class="detail-close" id="detailClose">${this._icon("x", 14)}Close</button>
          </div>
          <div class="detail-body">${bodyHtml}</div>
        </div>
      </div>
    `;
  }

  _openMoreInfo(entityId) {
    if (!entityId) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        detail: { entityId },
        bubbles: true,
        composed: true,
      })
    );
  }

  _icon(name, size = 14) {
    const paths = {
      zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
      wallet: '<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>',
      activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
      trendingUp: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
      shieldCheck: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/>',
      alertTriangle: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
      radar: '<path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/><path d="M4 6h.01"/><path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"/><path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"/><path d="M12 18h.01"/><path d="M17.99 11.66A6 6 0 0 1 15.77 16.67"/><circle cx="12" cy="12" r="2"/><path d="m13.41 10.59 5.66-5.66"/>',
      fileText: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
      calendar: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
      barChart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
      chevLeft: '<polyline points="15 18 9 12 15 6"/>',
      chevRight: '<polyline points="9 18 15 12 9 6"/>',
      chevDown: '<polyline points="6 9 12 15 18 9"/>',
      clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
      x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
      extLink: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
      checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
      eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
      wifiOff: '<line x1="2" y1="2" x2="22" y2="22"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M2 8.82a15 15 0 0 1 4.17-2.65"/><path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76"/><path d="M16.85 11.25a10 10 0 0 1 2.22 1.68"/><path d="M5 13a10 10 0 0 1 5.24-2.76"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
    };
    const body = paths[name] || "";
    return `<svg class="lucide" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  _fmtDuration(reqStr, compStr) {
    if (!reqStr || !compStr) return null;
    const req = new Date(String(reqStr).replace("Z", "+00:00"));
    const comp = new Date(String(compStr).replace("Z", "+00:00"));
    if (Number.isNaN(req.getTime()) || Number.isNaN(comp.getTime())) return null;
    const secs = Math.max(0, Math.floor((comp.getTime() - req.getTime()) / 1000));
    if (secs < 60) return `${secs}s`;
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    if (mins < 60) return `${mins}m ${rem}s`;
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    return `${hrs}h ${remM}m`;
  }

  _esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  _fmtMoney(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return "—";
    return `JMD ${n.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  _fmtKwh(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return "—";
    return `${n.toFixed(3)} kWh`;
  }

  _fmtDate(iso) {
    if (!iso) return "—";
    const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  _fmtDateShort(iso) {
    if (!iso) return "";
    const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  _fmtDateTime(dtStr) {
    if (!dtStr) return "—";
    const norm = String(dtStr).replace(" ", "T");
    const d = new Date(norm.length === 16 ? `${norm}:00` : norm);
    if (Number.isNaN(d.getTime())) return String(dtStr);
    return `${d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })} · ${d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    })}`;
  }

  _fmtHour(h) {
    const ampm = h >= 12 ? "PM" : "AM";
    const hr = h % 12 || 12;
    return `${hr} ${ampm}`;
  }

  _parseIsoDate(raw) {
    if (!raw) return "";
    const s = String(raw).trim();
    const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    const mdyMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (mdyMatch) {
      return `${mdyMatch[3]}-${mdyMatch[1].padStart(2, "0")}-${mdyMatch[2].padStart(2, "0")}`;
    }
    const parsed = new Date(s);
    if (Number.isNaN(parsed.getTime())) return "";
    return parsed.toISOString().slice(0, 10);
  }

  _addMonthsClamped(iso, deltaMonths, targetDay) {
    const y = Number(iso.slice(0, 4));
    const m = Number(iso.slice(5, 7)) - 1;
    const totalM = y * 12 + m + deltaMonths;
    const ny = Math.floor(totalM / 12);
    const nm = ((totalM % 12) + 12) % 12;
    const lastDay = new Date(ny, nm + 1, 0).getDate();
    const nd = Math.min(Math.max(1, targetDay), lastDay);
    return `${ny}-${String(nm + 1).padStart(2, "0")}-${String(nd).padStart(2, "0")}`;
  }

  _getCycleRange(offset = this._cycleOffset) {
    const curUsage = this._entity("current_period_usage");
    const rawStart = this._parseIsoDate(curUsage?.attributes?.period_start_date);
    const rawEnd = this._parseIsoDate(curUsage?.attributes?.period_end_date);
    const isAuto = Boolean(rawStart);

    const today = this._todayIso();
    const baseStart = rawStart || `${today.slice(0, 7)}-01`;
    const anchorDay = Number(baseStart.slice(8, 10)) || 1;

    if (offset === 0 && rawStart && rawEnd && rawEnd >= rawStart) {
      return { startIso: rawStart, endIso: rawEnd, isAuto, anchorDay };
    }

    const startIso = this._addMonthsClamped(baseStart, offset, anchorDay);
    const nextStart = this._addMonthsClamped(baseStart, offset + 1, anchorDay);
    const endDt = new Date(`${nextStart}T12:00:00`);
    endDt.setDate(endDt.getDate() - 1);
    const endIso = endDt.toISOString().slice(0, 10);
    return { startIso, endIso, isAuto, anchorDay };
  }

  _shiftDate(iso, interval, delta) {
    const d = new Date(`${iso}T12:00:00`);
    if (interval === "Hourly" || interval === "Daily") d.setDate(d.getDate() + delta);
    else if (interval === "Weekly") d.setDate(d.getDate() + delta * 7);
    else d.setFullYear(d.getFullYear() + delta);
    return d.toISOString().slice(0, 10);
  }

  _dateRangeFor(interval, dateIso) {
    const end = new Date(`${dateIso}T12:00:00`);
    const start = new Date(end);
    if (interval === "Hourly") {
      return [dateIso, dateIso];
    }
    if (interval === "Daily") {
      start.setDate(start.getDate() - 10);
      return [start.toISOString().slice(0, 10), dateIso];
    }
    if (interval === "Weekly") {
      start.setDate(start.getDate() - 56);
      return [start.toISOString().slice(0, 10), dateIso];
    }
    if (interval === "Cycle") {
      const { startIso, endIso } = this._getCycleRange(this._cycleOffset);
      return [startIso, endIso];
    }
    const yr = dateIso.slice(0, 4);
    return [`${yr}-01-01`, `${yr}-12-31`];
  }

  _dateLabel() {
    if (this._interval === "Monthly") return `Jan – Dec ${this._date.slice(0, 4)}`;
    if (this._interval === "Daily" || this._interval === "Weekly" || this._interval === "Cycle") {
      const [startIso, endIso] = this._dateRangeFor(this._interval, this._date);
      if (startIso.slice(0, 4) !== endIso.slice(0, 4)) {
        return `${this._fmtDateShort(startIso)}, ${startIso.slice(0, 4)} – ${this._fmtDateShort(endIso)}, ${endIso.slice(0, 4)}`;
      }
      return `${this._fmtDateShort(startIso)} – ${this._fmtDateShort(endIso)}`;
    }
    return this._fmtDate(this._date);
  }

  _refreshLiveChart() {
    const service = this._entity("service_status");
    const meter = this._entity("meter_status");
    const accountNumber =
      service?.attributes?.account_number ||
      meter?.attributes?.account_number ||
      this._config?.account_number ||
      "";
    if (!accountNumber) return;
    this._lastFetchKey = "";
    this._liveSeries = null;
    this._cycleRawItems = null;
    this._fetchLiveSeries(accountNumber);
  }

  async _fetchLiveSeries(accountNumber) {
    if (!accountNumber || !this._hass) return;
    const isCycle = this._interval === "Cycle";
    const apiInterval = isCycle ? "Daily" : this._interval;
    const [startDate, endDate] = this._dateRangeFor(this._interval, this._date);
    const key = `${accountNumber}|${this._interval}|${startDate}|${endDate}`;
    if (key === this._lastFetchKey && (this._liveSeries || (isCycle && this._cycleRawItems))) {
      if (isCycle && this._cycleRawItems) {
        this._liveSeries = this._normalizeSeries(this._cycleRawItems, "Cycle", this._date);
        this._render();
      }
      return;
    }

    this._lastFetchKey = key;
    this._loading = true;
    this._error = "";
    this._render();

    try {
      const resp = await this._hass.callWS({
        type: "call_service",
        domain: "myjps",
        service: "get_usage_history",
        service_data: {
          account_number: accountNumber,
          interval_type: apiInterval,
          start_date: startDate,
          end_date: endDate,
        },
        return_response: true,
      });
      const usage = resp?.response?.usage || resp?.usage || [];
      if (isCycle) this._cycleRawItems = usage;
      this._liveSeries = this._normalizeSeries(usage, this._interval, this._date);
    } catch (err) {
      this._error = "Could not load selected period";
      this._liveSeries = null;
      if (isCycle) this._cycleRawItems = null;
    } finally {
      this._loading = false;
      this._render();
    }
  }

  _mondayIso(iso) {
    const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    const day = d.getDay(); // 0=Sun, 1=Mon, ...
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return d.toISOString().slice(0, 10);
  }

  _normalizeSeries(items, interval, dateIso) {
    if (interval === "Hourly") {
      const byHour = {};
      (items || []).forEach((i) => {
        const rd = i.readDate || "";
        if (rd.slice(0, 10) === dateIso) {
          byHour[Number(rd.slice(11, 13))] = Number(i.usageValue || 0);
        }
      });
      return Array.from({ length: 24 }, (_, h) => {
        const hasReading = Object.prototype.hasOwnProperty.call(byHour, h);
        return {
          label: `${this._fmtDate(dateIso)} · ${this._fmtHour(h)}`,
          short: this._fmtHour(h),
          val: hasReading ? byHour[h] : 0,
          reported: hasReading,
        };
      });
    }
    if (interval === "Daily") {
      const [startIso, endIso] = this._dateRangeFor("Daily", dateIso);
      const byDate = {};
      (items || []).forEach((i) => {
        const d = (i.readDate || "").slice(0, 10);
        if (d) byDate[d] = (byDate[d] || 0) + Number(i.usageValue || 0);
      });
      const out = [];
      const cur = new Date(`${startIso}T12:00:00`);
      const end = new Date(`${endIso}T12:00:00`);
      while (cur <= end) {
        const iso = cur.toISOString().slice(0, 10);
        out.push({
          label: this._fmtDate(iso),
          short: this._fmtDateShort(iso),
          val: byDate[iso] || 0,
        });
        cur.setDate(cur.getDate() + 1);
      }
      return out;
    }
    if (interval === "Weekly") {
      const byWeek = {};
      (items || []).forEach((i) => {
        const d = (i.readDate || "").slice(0, 10);
        if (!d) return;
        const wkKey = this._mondayIso(d);
        byWeek[wkKey] = (byWeek[wkKey] || 0) + Number(i.usageValue || 0);
      });
      const endMon = new Date(`${this._mondayIso(dateIso)}T12:00:00`);
      const out = [];
      for (let idx = 7; idx >= 0; idx -= 1) {
        const monDt = new Date(endMon);
        monDt.setDate(endMon.getDate() - idx * 7);
        const sunDt = new Date(monDt);
        sunDt.setDate(monDt.getDate() + 6);
        const monIso = monDt.toISOString().slice(0, 10);
        const sunIso = sunDt.toISOString().slice(0, 10);
        const wkOfMonth = Math.ceil(monDt.getDate() / 7);
        const mon = monDt.toLocaleDateString("en-US", { month: "short" });
        out.push({
          label: `Week ${wkOfMonth} · ${this._fmtDateShort(monIso)} – ${this._fmtDateShort(sunIso)}`,
          short: `${mon} Wk ${wkOfMonth}`,
          val: byWeek[monIso] || 0,
        });
      }
      return out;
    }
    if (interval === "Cycle") {
      const { startIso, endIso } = this._getCycleRange(this._cycleOffset);
      const byDate = {};
      (items || []).forEach((i) => {
        const d = (i.readDate || "").slice(0, 10);
        if (d) byDate[d] = (byDate[d] || 0) + Number(i.usageValue || 0);
      });
      const days = [];
      const cur = new Date(`${startIso}T12:00:00`);
      const end = new Date(`${endIso}T12:00:00`);
      while (cur <= end) {
        const iso = cur.toISOString().slice(0, 10);
        days.push({
          iso,
          label: this._fmtDate(iso),
          short: this._fmtDateShort(iso),
          val: byDate[iso] || 0,
        });
        cur.setDate(cur.getDate() + 1);
      }
      if (this._cycleGranularity === "Weeks") {
        const weeks = [];
        for (let i = 0; i < days.length; i += 7) {
          const slice = days.slice(i, i + 7);
          const wNum = Math.floor(i / 7) + 1;
          const sIso = slice[0].iso;
          const eIso = slice[slice.length - 1].iso;
          weeks.push({
            label: `Cycle Wk ${wNum} · ${this._fmtDateShort(sIso)} – ${this._fmtDateShort(eIso)}`,
            short: `Wk ${wNum}`,
            val: slice.reduce((acc, d) => acc + d.val, 0),
          });
        }
        return weeks;
      }
      return days;
    }
    const yr = String(dateIso).slice(0, 4);
    const byMonth = {};
    (items || []).forEach((i) => {
      const raw = i.readDate || i.intervalStartTime || "";
      const ym = raw.slice(0, 7);
      if (ym.startsWith(yr)) {
        byMonth[ym] = (byMonth[ym] || 0) + Number(i.usageValue ?? i.usage ?? 0);
      }
    });
    return Array.from({ length: 12 }, (_, mIdx) => {
      const mm = String(mIdx + 1).padStart(2, "0");
      const ym = `${yr}-${mm}`;
      const d = new Date(`${ym}-15T12:00:00`);
      const m = d.toLocaleDateString("en-US", { month: "short" });
      return {
        label: `${m} ${yr}`,
        short: m,
        val: byMonth[ym] || 0,
      };
    });
  }

  _cachedSeries(hourlyEntity, dailyEntity, lastBilledEntity) {
    if (this._interval === "Monthly") {
      const yr = this._date.slice(0, 4);
      const all = lastBilledEntity?.attributes?.monthly_history || [];
      const filtered = all.filter((i) =>
        (i.intervalStartTime || "").startsWith(yr)
      );
      return this._normalizeSeries(filtered.length ? filtered : all.slice(-12), "Monthly", this._date);
    }
    if (this._interval === "Daily") {
      const hist = dailyEntity?.attributes?.daily_history || [];
      return this._normalizeSeries(hist, "Daily", this._date);
    }
    if (this._interval === "Weekly") {
      return [];
    }
    if (this._interval === "Cycle") {
      const hist = dailyEntity?.attributes?.daily_history || [];
      return this._normalizeSeries(hist, "Cycle", this._date);
    }
    const hist = hourlyEntity?.attributes?.hourly_history || [];
    return this._normalizeSeries(hist, "Hourly", this._date);
  }

  _buildChartSvg(series, estRate = 0) {
    const w = 420;
    const h = 132;
    const padTop = 10;
    const padBot = 4;
    const gridLines = [0.25, 0.5, 0.75, 1]
      .map((f) => {
        const gy = h - f * (h - padTop - padBot);
        return `<line x1="0" y1="${gy.toFixed(1)}" x2="${w}" y2="${gy.toFixed(1)}" stroke="var(--divider-color, rgba(148,163,184,0.18))" stroke-dasharray="3 4" />`;
      })
      .join("");

    if (this._loading) {
      const countMap = { Hourly: 24, Daily: 11, Weekly: 8, Monthly: 12 };
      const count = countMap[this._interval] || 12;
      const gap = count > 16 ? 3 : 6;
      const bw = Math.max(4, (w - gap * (count - 1)) / count);
      const pattern = [0.26, 0.44, 0.62, 0.82, 0.56, 0.72, 0.90, 0.48, 0.66, 0.38, 0.54, 0.76];
      const skelBars = Array.from({ length: count }, (_, idx) => {
        const frac = pattern[idx % pattern.length];
        const bh = Math.max(10, frac * (h - padTop - padBot));
        const x = idx * (bw + gap);
        const y = h - bh;
        const delay = Math.min(idx * 35, 500);
        return `<rect class="skel-svg-bar" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" style="animation-delay:${delay}ms" />`;
      }).join("");
      return `
        <svg class="chart-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="Loading usage data">
          ${gridLines}
          ${skelBars}
        </svg>
        <div class="chart-axis">
          <span class="skel-line" style="width:40px"></span>
          <span class="skel-line" style="width:40px"></span>
          <span class="skel-line" style="width:40px"></span>
        </div>
      `;
    }
    if (!series || !series.length) {
      return `<div class="muted" style="padding:48px 0;text-align:center;">${this._error || "No readings for this period"}</div>`;
    }
    const max = Math.max(...series.map((s) => s.val), 0.05);
    const gap = series.length > 16 ? 3 : 6;
    const bw = Math.max(4, (w - gap * (series.length - 1)) / series.length);
    const gid = `myjpsGrad_${Math.random().toString(36).slice(2, 7)}`;
    const chartAnimKey = `${this._interval}|${this._cycleGranularity}|${this._cycleOffset}|${this._date}|${series.map((s) => s.val.toFixed(3)).join(",")}`;
    const shouldAnimateBars = chartAnimKey !== this._lastChartAnimKey;
    this._lastChartAnimKey = chartAnimKey;

    const bars = series
      .map((s, idx) => {
        const isHourly = this._interval === "Hourly";
        const isPending = isHourly && s.reported === false;
        const effectiveVal = !isPending && s.val >= 0.005 ? s.val : 0;
        const bh = effectiveVal > 0 ? Math.max(6, (effectiveVal / max) * (h - padTop - padBot)) : isHourly ? 5 : 3;
        const x = idx * (bw + gap);
        const y = h - bh;
        const hitW = bw + gap;
        const hitX = Math.max(0, x - gap / 2);
        let rectHtml;
        let valText;
        let costText = "";
        let noteText = "";
        if (isPending) {
          rectHtml = `<rect class="bar-rect" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="transparent" stroke="rgba(100,116,139,0.52)" stroke-width="1.2" stroke-dasharray="2.5 2" />`;
          valText = "Pending";
          noteText = "No reading from JPS yet";
        } else if (isHourly && effectiveVal === 0) {
          rectHtml = `<rect class="bar-rect" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="#10b981" />`;
          valText = `${s.val.toFixed(3)} kWh`;
          if (estRate > 0 && s.val > 0) {
            costText = `~JMD ${(s.val * estRate).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          }
          noteText = s.val > 0 ? "Reported · Negligible (< 0.005 kWh)" : "Reported · No grid draw";
        } else {
          const fill = effectiveVal > 0 ? `url(#${gid})` : "rgba(148,163,184,0.22)";
          valText = `${s.val.toFixed(3)} kWh`;
          if (estRate > 0 && s.val > 0) {
            costText = `~JMD ${(s.val * estRate).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          }
          const delay = Math.min(idx * 22, 480);
          const animCls = effectiveVal > 0 && shouldAnimateBars ? "bar-anim" : "";
          rectHtml = `<rect class="bar-rect ${animCls}" style="animation-delay:${delay}ms" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${fill}" />`;
        }
        return `<g class="bar-group" data-label="${s.label.replace(/"/g, "&quot;")}" data-val="${valText}" data-cost="${costText}" data-note="${noteText.replace(/"/g, "&quot;")}" data-pending="${isPending ? "1" : ""}" data-x="${(((x + bw / 2) / w) * 100).toFixed(2)}">
          <rect class="bar-hit" x="${hitX.toFixed(1)}" y="0" width="${hitW.toFixed(1)}" height="${h}" fill="transparent" />
          ${rectHtml}
        </g>`;
      })
      .join("");

    const slideCls =
      shouldAnimateBars && this._slideDir < 0
        ? "slide-left"
        : shouldAnimateBars && this._slideDir > 0
        ? "slide-right"
        : "";
    if (shouldAnimateBars) this._slideDir = 0;

    return `
      <div class="chart-wrap ${slideCls}">
        <div class="chart-tooltip" id="chartTooltip" hidden>
          <div class="tt-label"><span class="tt-dot"></span><span id="ttLabelText"></span></div>
          <div class="tt-val" id="ttValText"></div>
          <div class="tt-cost" id="ttCostText" hidden></div>
          <div class="tt-note" id="ttNoteText" hidden></div>
        </div>
        <svg class="chart-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
          <defs>
            <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="var(--mj-accent-1, #3cd2a5)" />
              <stop offset="100%" stop-color="var(--mj-accent-2, #4e9cff)" />
            </linearGradient>
          </defs>
          ${gridLines}
          ${bars}
        </svg>
        <div class="chart-axis ${this._interval !== "Hourly" ? "all-labels" : ""}">
          ${
            this._interval === "Hourly"
              ? `<span>${series[0]?.short || ""}</span><span>${series[6]?.short || ""}</span><span>${series[12]?.short || ""}</span><span>${series[18]?.short || ""}</span><span>${series[23]?.short || ""}</span>`
              : (() => {
                  const maxLabels = 7;
                  const showAll = series.length <= 14;
                  const step = showAll ? 1 : Math.ceil((series.length - 1) / (maxLabels - 1));
                  return series
                    .map((s, idx) => {
                      if (!showAll && idx !== series.length - 1 && idx % step !== 0) return "";
                      if (!showAll && idx !== series.length - 1 && series.length - 1 - idx < Math.ceil(step * 0.55)) return "";
                      const x = idx * (bw + gap);
                      const pctX = (((x + bw / 2) / w) * 100).toFixed(2);
                      return `<span class="ax-lbl" style="left:${pctX}%">${this._esc(s.short)}</span>`;
                    })
                    .join("");
                })()
          }
        </div>
        ${
          this._interval === "Hourly"
            ? `<div class="state-legend"><span class="state-leg-item"><span class="sw-zero"></span>Reported ~0 (&lt; 0.005 kWh)</span><span class="state-leg-item"><span class="sw-pend"></span>Pending (no reading yet)</span></div>`
            : ""
        }
      </div>
    `;
  }

  _render(sig) {
    if (!this.shadowRoot || !this._hass || !this._config) return;
    const isFirstPaint = !this._hasEntered;
    this._hasEntered = true;
    const animChecks = this._animDrawer === "checks";
    const animBills = this._animDrawer === "bills";
    this._animDrawer = "";
    const prevTimelineScroll = this.shadowRoot.querySelector(".timeline")?.scrollTop || 0;
    const prevBillsScroll = this.shadowRoot.querySelector(".bills")?.scrollTop || 0;
    this._lastSig = sig !== undefined ? sig : this._computeSignature();

    const service = this._entity("service_status");
    const meter = this._entity("meter_status");
    const balance = this._entity("balance_outstanding");
    const dueDate = this._entity("bill_due_date");
    const curUsage = this._entity("current_period_usage");
    const curCharges = this._entity("current_period_charges");
    const curBill = this._entity("current_bill");
    const projBill = this._entity("projected_bill");
    const budget = this._entity("monthly_budget");
    const hourly = this._entity("latest_hourly_usage");
    const daily = this._entity("daily_usage");
    const lastBilled = this._entity("last_billed_usage");
    const pdf = this._entity("latest_bill_pdf");
    const inOutage = this._entity("in_outage");
    const checkBtn = this._entity("check_meter_status");

    const svcState = service?.state || "—";
    const meterState = meter?.state || "—";
    const meterOk = meterState.toLowerCase() === "available";
    const outageOn = inOutage?.state === "on";
    const meterNum = service?.attributes?.meter_number || meter?.attributes?.meter_number || "";
    const accountNumber =
      service?.attributes?.account_number ||
      meter?.attributes?.account_number ||
      this._config.account_number ||
      "";

    const curAmt = Number(curCharges?.state || 0);
    const curKwh = Number(curUsage?.state || 0);
    const lastBillAmt =
      Number(curBill?.state || 0) ||
      Number(balance?.attributes?.current_charges || 0) ||
      Number(balance?.attributes?.bill_balance || 0) ||
      Number(balance?.state || 0);
    const lastBillKwh =
      Number(lastBilled?.state || 0) ||
      Number(balance?.attributes?.billed_usage_kwh || 0);
    const lastBillRate = lastBillKwh >= 0.1 && lastBillAmt > 0 ? lastBillAmt / lastBillKwh : 0;
    const cycleRate = curKwh >= 0.1 && curAmt > 0 ? curAmt / curKwh : 0;
    const estRate = lastBillRate > 0 ? lastBillRate : cycleRate;
    let rateTip = "";
    if (lastBillRate > 0) {
      rateTip = `Based on last bill: JMD ${lastBillAmt.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ÷ ${lastBillKwh.toFixed(2)} kWh`;
    } else if (cycleRate > 0) {
      rateTip = `Based on this cycle: JMD ${curAmt.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ÷ ${curKwh.toFixed(2)} kWh`;
    }
    const rawBudget = Number(budget?.state || 0);
    const hasBudget = rawBudget > 0;
    const autoBudget =
      lastBillAmt > 0
        ? Math.ceil(lastBillAmt / 5000) * 5000
        : this._config.default_budget;
    const effBudget = hasBudget ? rawBudget : autoBudget;
    const budgetLabelSuffix = hasBudget
      ? ""
      : lastBillAmt > 0
      ? " (auto)"
      : " (default)";
    const budgetTip = hasBudget
      ? "Click for monthly budget history"
      : lastBillAmt > 0
      ? "Auto-sized from your last bill (set a budget in MyJPS to customize)"
      : "Default budget (set a budget in MyJPS to customize)";
    const projAmt = Number(projBill?.state || 0);
    const pct = effBudget > 0 ? Math.min(100, (curAmt / effBudget) * 100) : 0;
    const projPct = effBudget > 0 ? Math.min(100, (projAmt / effBudget) * 100) : 0;

    const dueStr = dueDate?.state && dueDate.state !== "unknown" ? dueDate.state : "";
    const bills = pdf?.attributes?.bills || [];
    const checks = meter?.attributes?.status_history || [];
    const latestCheck = checks[0] || null;
    const checkOk = (latestCheck?.status || meterState).toLowerCase() === "available";
    const checkInProgress =
      Boolean(meter?.attributes?.check_in_progress) ||
      meter?.attributes?.can_perform_check === false ||
      this._checking;
    const checkDisabledMsg =
      meter?.attributes?.check_message ||
      "A meter status check is already in progress.";

    const series =
      this._liveSeries || this._cachedSeries(hourly, daily, lastBilled);
    const total = series.reduce((s, p) => s + p.val, 0);
    const peak = series.reduce(
      (best, p) => (p.val > best.val ? p : best),
      { label: "—", val: 0 }
    );

    const dots = [...checks]
      .slice(0, 6)
      .reverse()
      .map(
        (c) =>
          `<span class="spark-dot tip-right ${(c.status || "").toLowerCase() === "available" ? "ok" : "warn"}" data-tip="${this._esc(`${this._fmtDateTime(c.request_date)} — ${c.status || "—"}${c.duration ? ` (${c.duration})` : ""}`)}"></span>`
      )
      .join("");

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        @keyframes cardFadeUp {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes barRise {
          from { transform: scaleY(0); opacity: 0.35; }
          to { transform: scaleY(1); opacity: 1; }
        }
        @keyframes barFillIn {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
        @keyframes shimmer {
          0% { background-position: -220% 0; }
          100% { background-position: 220% 0; }
        }
        @keyframes statusPulse {
          0% { box-shadow: 0 0 0 0 rgba(60,210,165,0.45); }
          70% { box-shadow: 0 0 0 7px rgba(60,210,165,0); }
          100% { box-shadow: 0 0 0 0 rgba(60,210,165,0); }
        }
        @keyframes statusPulseWarn {
          0% { box-shadow: 0 0 0 0 rgba(255,176,32,0.45); }
          70% { box-shadow: 0 0 0 7px rgba(255,176,32,0); }
          100% { box-shadow: 0 0 0 0 rgba(255,176,32,0); }
        }
        @keyframes slideDown {
          from { opacity: 0; transform: translateY(-6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes drawerOut {
          from { opacity: 1; transform: translateY(0); max-height: 220px; }
          to { opacity: 0; transform: translateY(-6px); max-height: 0; padding-top: 0; padding-bottom: 0; margin-top: 0; border-width: 0; }
        }
        .timeline.drawer-closing, .bills.drawer-closing {
          overflow: hidden;
          animation: drawerOut 0.19s cubic-bezier(0.4, 0, 1, 1) forwards;
          pointer-events: none;
        }
        @keyframes tooltipPop {
          from { opacity: 0; transform: translate(-50%, 5px) scale(0.96); }
          to { opacity: 1; transform: translate(-50%, 0) scale(1); }
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        @keyframes chartSlideLeft {
          from { opacity: 0; transform: translateX(-18px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes chartSlideRight {
          from { opacity: 0; transform: translateX(18px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes calPop {
          from { opacity: 0; transform: translateY(-6px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes rowIn {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes kpiPop {
          from { opacity: 0.4; transform: translateY(3px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .chart-wrap.slide-left { animation: chartSlideLeft 0.34s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .chart-wrap.slide-right { animation: chartSlideRight 0.34s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .chart-kpis.kpi-anim { animation: kpiPop 0.28s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .date-pill-wrap { position: relative; }
        .cal-popover {
          position: absolute; right: 0; top: calc(100% + 10px); z-index: 60;
          width: 278px; padding: 14px;
          background: var(--card-background-color, #161d26);
          backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.24));
          border-radius: 16px;
          box-shadow: 0 22px 52px rgba(0, 0, 0, 0.42);
          animation: calPop 0.18s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        @supports (background: color-mix(in srgb, red 50%, blue)) {
          .cal-popover {
            background: color-mix(in srgb, var(--card-background-color, #161d26) 96%, transparent);
          }
        }
        .cal-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
        .cal-title { font-size: 0.88rem; font-weight: 700; letter-spacing: -0.01em; }
        .cal-nav {
          width: 28px; height: 28px; border-radius: 8px;
          border: 1px solid var(--divider-color, rgba(148,163,184,0.2));
          background: rgba(148,163,184,0.09); color: var(--primary-text-color);
          display: inline-flex; align-items: center; justify-content: center;
          cursor: pointer; transition: background 0.14s ease, transform 0.1s ease;
        }
        .cal-nav:hover { background: rgba(148,163,184,0.2); }
        .cal-nav:active { transform: scale(0.92); }
        .cal-dow {
          display: grid; grid-template-columns: repeat(7, 1fr);
          text-align: center; font-size: 0.68rem; font-weight: 700;
          color: var(--secondary-text-color); margin-bottom: 6px;
        }
        .cal-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; }
        .cal-year-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
        .cal-day {
          height: 32px; border: none; border-radius: 9px;
          background: transparent; color: var(--primary-text-color);
          font-size: 0.78rem; font-weight: 600; font-family: inherit;
          cursor: pointer; font-variant-numeric: tabular-nums;
          transition: background 0.12s ease, transform 0.1s ease, color 0.12s ease;
        }
        .cal-day:hover { background: rgba(148,163,184,0.18); transform: scale(1.06); }
        .cal-day.today { box-shadow: inset 0 0 0 1.5px var(--mj-accent-1, #3cd2a5); }
        .cal-day.selected {
          background: linear-gradient(135deg, var(--mj-accent-1, #3cd2a5), var(--mj-accent-2, #4e9cff));
          color: #0b1117; font-weight: 700;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
        }
        .cal-day.future { opacity: 0.42; }
        .cal-foot {
          display: flex; gap: 8px; margin-top: 12px; padding-top: 10px;
          border-top: 1px solid var(--divider-color, rgba(148,163,184,0.16));
        }
        .cal-quick {
          flex: 1; padding: 6px 10px; border-radius: 9px;
          border: 1px solid var(--divider-color, rgba(148,163,184,0.22));
          background: rgba(148,163,184,0.1); color: var(--primary-text-color);
          font-size: 0.75rem; font-weight: 600; font-family: inherit;
          cursor: pointer; transition: filter 0.14s ease, transform 0.1s ease;
        }
        .cal-quick.primary {
          background: var(--mj-btn-bg, rgba(78,156,255,0.16));
          border-color: var(--mj-btn-bd, rgba(78,156,255,0.42));
        }
        .cal-quick:hover { filter: brightness(1.16); }
        .cal-quick:active { transform: scale(0.96); }
        ha-card {
          display: block;
          padding: 26px 28px;
          color: var(--primary-text-color);
          background:
            linear-gradient(180deg, rgba(255,255,255,0.035) 0%, rgba(255,255,255,0) 42%),
            var(--ha-card-background, var(--card-background-color, #161d26));
          border: 1px solid var(--divider-color, rgba(148,163,184,0.16));
          border-radius: var(--ha-card-border-radius, 20px);
          box-shadow:
            0 1px 2px rgba(0,0,0,0.08),
            0 14px 36px -8px rgba(0,0,0,0.26);
          overflow: visible;
          position: relative;
          font-family: var(--paper-font-body1_-_font-family, system-ui, sans-serif);
          animation: cardFadeUp 0.42s cubic-bezier(0.22, 1, 0.36, 1) both;
          transition: box-shadow 0.22s ease, border-color 0.22s ease;
        }
        ha-card:hover {
          box-shadow:
            0 2px 6px rgba(0,0,0,0.1),
            0 18px 44px -8px rgba(0,0,0,0.32);
        }
        [data-tip] { position: relative; }
        [data-tip]::after {
          content: attr(data-tip);
          position: absolute;
          bottom: calc(100% + 9px);
          left: 50%;
          transform: translate(-50%, 4px) scale(0.96);
          padding: 6px 11px;
          border-radius: 9px;
          background: rgba(15, 23, 34, 0.94);
          backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
          color: #f1f5f9;
          border: 1px solid rgba(148, 163, 184, 0.25);
          box-shadow: 0 10px 26px rgba(0, 0, 0, 0.38);
          font-size: 0.72rem; font-weight: 600; line-height: 1.3;
          white-space: nowrap;
          pointer-events: none;
          opacity: 0;
          z-index: 40;
          transition: opacity 0.16s ease, transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);
        }
        [data-tip]:hover::after {
          opacity: 1;
          transform: translate(-50%, 0) scale(1);
        }
        [data-tip].tip-right::after { left: auto; right: 0; transform: translate(0, 4px) scale(0.96); }
        [data-tip].tip-right:hover::after { transform: translate(0, 0) scale(1); }
        [data-tip].tip-left::after { left: auto; right: calc(100% + 10px); bottom: 50%; transform: translate(4px, 50%) scale(0.96); }
        [data-tip].tip-left:hover::after { transform: translate(0, 50%) scale(1); }
        .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 18px; }
        .card-title { font-size: 1.28rem; font-weight: 700; line-height: 1.2; letter-spacing: -0.015em; }
        .card-sub { font-size: 0.84rem; color: var(--secondary-text-color); margin-top: 3px; }
        .badges { display: flex; gap: 7px; flex-wrap: wrap; justify-content: flex-end; }
        .lucide { flex-shrink: 0; vertical-align: middle; }
        .badge { display: inline-flex; align-items: center; gap: 5px; font-size: 0.76rem; font-weight: 600; padding: 4px 11px; border-radius: 999px; border: 1px solid transparent; white-space: nowrap; }
        .badge[data-entity], .clickable-val { cursor: pointer; transition: filter 0.14s ease, opacity 0.14s ease; }
        .badge[data-entity]:hover, .clickable-val:hover { filter: brightness(1.18); text-decoration: underline; text-decoration-color: rgba(148,163,184,0.45); text-underline-offset: 3px; }
        .box.clickable-box { cursor: pointer; transition: border-color 0.16s ease, background 0.16s ease, transform 0.12s ease; }
        .box.clickable-box:hover { border-color: rgba(78,156,255,0.48); background: rgba(148,163,184,0.12); transform: translateY(-1px); }
        .box.clickable-box:active { transform: translateY(0) scale(0.99); }
        .badge.ok { background: var(--mj-ok-bg, rgba(60,210,165,0.14)); color: var(--mj-ok, #3cd2a5); border-color: var(--mj-ok-bd, rgba(60,210,165,0.32)); }
        .badge.warn { background: rgba(255,176,32,0.14); color: #ffb020; border-color: rgba(255,176,32,0.32); }
        .badge.err { background: rgba(239,68,68,0.18); color: #f87171; border-color: rgba(239,68,68,0.4); }

        .money-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
        .box {
          background:
            linear-gradient(145deg, rgba(148,163,184,0.11) 0%, rgba(148,163,184,0.05) 100%);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.16));
          border-radius: 15px;
          padding: 15px 18px;
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.05);
        }
        .lbl { display: inline-flex; align-items: center; gap: 5px; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.06em; font-weight: 600; color: var(--secondary-text-color); }
        .val { font-size: 1.48rem; font-weight: 800; margin-top: 6px; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
        .hint { font-size: 0.78rem; color: var(--secondary-text-color); margin-top: 3px; }

        .budget-sec { padding: 16px 0; border-top: 1px solid var(--divider-color, rgba(148,163,184,0.16)); border-bottom: 1px solid var(--divider-color, rgba(148,163,184,0.16)); margin-bottom: 18px; }
        .row { display: flex; justify-content: space-between; align-items: baseline; font-size: 0.88rem; margin-bottom: 8px; gap: 8px; }
        .bar-bg { position: relative; height: 11px; border-radius: 999px; background: rgba(148,163,184,0.2); overflow: visible; }
        .bar-fill {
          height: 100%; border-radius: 999px;
          background: linear-gradient(90deg, var(--mj-accent-2, #4e9cff), var(--mj-accent-1, #3cd2a5));
          transform-origin: left center;
          animation: barFillIn 0.7s cubic-bezier(0.22, 1, 0.36, 1) both;
          transition: width 0.55s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .bar-fill.over { background: linear-gradient(90deg, #f59e0b, #ef4444); }
        .marker { position: absolute; top: -4px; bottom: -4px; width: 3px; background: #ffb020; border-radius: 2px; cursor: pointer; transition: left 0.55s cubic-bezier(0.22, 1, 0.36, 1); }
        .stats { display: flex; justify-content: space-between; font-size: 0.8rem; color: var(--secondary-text-color); margin-top: 8px; }

        .chart-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 10px; }
        .skel-svg-bar {
          fill: rgba(148,163,184,0.22);
          animation: skelPulse 1.3s ease-in-out infinite;
        }
        @keyframes skelPulse {
          0%, 100% { fill: rgba(148,163,184,0.12); }
          50% { fill: rgba(148,163,184,0.34); }
        }
        .chart-title { display: inline-flex; align-items: center; gap: 7px; font-size: 1.02rem; font-weight: 700; }
        .detail-head h3 { display: inline-flex; align-items: center; gap: 8px; margin: 0; font-size: 1rem; font-weight: 700; }
        .detail-close {
          display: inline-flex; align-items: center; gap: 4px;
          background: rgba(148,163,184,0.12); color: var(--primary-text-color);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.2));
          border-radius: 8px; padding: 5px 11px; font-size: 0.78rem; font-weight: 600; cursor: pointer;
        }
        .modal-bar-fill.nz { background: linear-gradient(180deg, var(--mj-accent-1, #3cd2a5), var(--mj-accent-2, #4e9cff)); }
        .tt-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--mj-accent-1, #3cd2a5); box-shadow: 0 0 6px var(--mj-accent-1, #3cd2a5); }
        .status-dot.ok { background: var(--mj-ok, #3cd2a5); animation: statusPulse 2.4s ease-out infinite; }
        .spark-dot.ok { background: var(--mj-ok, #3cd2a5); }
        .tl-dot.ok { background: var(--mj-ok, #3cd2a5); }
        button.act {
          flex: 1; background: var(--mj-btn-bg, rgba(78,156,255,0.14)); color: var(--primary-text-color);
          border: 1px solid var(--mj-btn-bd, rgba(78,156,255,0.4)); border-radius: 12px;
          padding: 12px 16px; font-size: 0.88rem; font-weight: 600; cursor: pointer;
          display: inline-flex; align-items: center; justify-content: center; gap: 8px;
          transition: background 0.16s ease, border-color 0.16s ease, transform 0.1s ease;
        }
        button.act:hover { filter: brightness(1.12); }
        .bill-links a { display: inline-flex; align-items: center; gap: 3px; color: var(--mj-accent-2, #4e9cff); text-decoration: none; font-weight: 600; margin-left: 14px; font-size: 0.8rem; cursor: pointer; }
        .quick-view-btn {
          display: inline-flex; align-items: center; gap: 4px;
          background: var(--mj-btn-bg, rgba(78,156,255,0.14));
          border: 1px solid var(--mj-btn-bd, rgba(78,156,255,0.36));
          color: var(--primary-text-color);
          border-radius: 999px; padding: 3px 10px;
          font-size: 0.72rem; font-weight: 600; font-family: inherit;
          cursor: pointer; transition: filter 0.14s ease, transform 0.1s ease;
        }
        .quick-view-btn:hover { filter: brightness(1.18); }
        .quick-view-btn:active { transform: scale(0.95); }
        .bill-viewer-modal { max-width: 920px; width: 94vw; height: 86vh; max-height: 86vh; }
        .bill-modal-actions { display: flex; align-items: center; gap: 8px; }
        .bill-tabs {
          display: inline-flex; background: rgba(148,163,184,0.12);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.2));
          border-radius: 8px; padding: 2px;
        }
        .bill-tab {
          background: transparent; border: none; color: var(--secondary-text-color);
          font-size: 0.74rem; font-weight: 600; font-family: inherit;
          padding: 4px 10px; border-radius: 6px; cursor: pointer;
        }
        .bill-tab.active {
          background: var(--mj-accent-2, #4e9cff); color: #0b1117;
        }
        .bill-viewer-body {
          flex: 1; background: rgba(0, 0, 0, 0.28);
          display: flex; align-items: center; justify-content: center;
          overflow: auto; min-height: 0;
        }
        .bill-iframe { width: 100%; height: 100%; border: none; background: #fff; }
        .bill-img { max-width: 100%; max-height: 100%; object-fit: contain; padding: 12px; }
        a.detail-close { text-decoration: none; }
        .chart-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .interval-select {
          appearance: none; -webkit-appearance: none;
          background: rgba(148,163,184,0.12) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238b9bb0' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E") no-repeat right 10px center;
          color: var(--primary-text-color);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.2));
          border-radius: 999px; padding: 7px 28px 7px 13px;
          font-size: 0.82rem; font-weight: 600; cursor: pointer; outline: none;
          transition: background-color 0.15s ease, border-color 0.15s ease;
        }
        .interval-select:hover { border-color: rgba(78,156,255,0.45); }
        .date-pill {
          display: inline-flex; align-items: center; gap: 2px;
          background: rgba(148,163,184,0.12);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.2));
          border-radius: 999px; padding: 3px 6px;
        }
        .nav-btn {
          background: transparent; border: none; color: var(--secondary-text-color);
          width: 26px; height: 26px; border-radius: 50%; cursor: pointer;
          font-size: 1.05rem; line-height: 1; display: inline-flex; align-items: center; justify-content: center; padding: 0;
          transition: background 0.14s ease, color 0.14s ease, transform 0.1s ease;
        }
        .nav-btn:hover { background: rgba(148,163,184,0.2); color: var(--primary-text-color); }
        .nav-btn:active { transform: scale(0.9); }
        .date-trigger {
          position: relative; display: inline-flex; align-items: center; gap: 6px;
          color: var(--primary-text-color); font-size: 0.82rem; font-weight: 600;
          padding: 4px 8px; border-radius: 6px; cursor: pointer; font-variant-numeric: tabular-nums;
        }
        .date-trigger svg { width: 14px; height: 14px; stroke: var(--secondary-text-color); }
        .hidden-picker { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; border: none; }

        .chart-kpis { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; font-size: 0.8rem; color: var(--secondary-text-color); margin-bottom: 10px; align-items: center; }
        .kpi-left { display: flex; gap: 16px; flex-wrap: wrap; align-items: center; }
        .total-cost {
          color: var(--primary-text-color);
          font-weight: 700;
          padding: 2px 7px;
          border-radius: 6px;
          background: rgba(148,163,184,0.12);
          font-variant-numeric: tabular-nums;
          margin-left: 4px;
        }
        .rate-pill {
          display: inline-flex; align-items: center; gap: 4px;
          padding: 3px 9px; border-radius: 999px;
          background: var(--mj-ok-bg, rgba(60,210,165,0.12));
          border: 1px solid var(--mj-ok-bd, rgba(60,210,165,0.28));
          color: var(--primary-text-color);
          font-size: 0.72rem; font-weight: 700;
          font-variant-numeric: tabular-nums;
          cursor: help;
        }
        .tt-cost { font-size: 0.74rem; color: var(--mj-accent-1, #3cd2a5); font-weight: 600; margin-top: 1px; font-variant-numeric: tabular-nums; }
        .tt-cost[hidden] { display: none; }
        .tt-note { font-size: 0.7rem; font-weight: 600; color: #34d399; margin-top: 2px; }
        .tt-note.pend { color: #94a3b8; }
        .tt-note[hidden] { display: none; }
        .state-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-top: 8px; font-size: 0.69rem; color: var(--secondary-text-color); font-weight: 600; }
        .state-leg-item { display: inline-flex; align-items: center; gap: 5px; }
        .sw-zero { width: 12px; height: 5px; border-radius: 2px; background: #10b981; display: inline-block; }
        .sw-pend { width: 12px; height: 5px; border-radius: 2px; border: 1.2px dashed rgba(100,116,139,0.55); display: inline-block; }
        .chart-kpis strong { color: var(--primary-text-color); font-variant-numeric: tabular-nums; }
        .chart-box { position: relative; background: rgba(148,163,184,0.06); border: 1px solid var(--divider-color, rgba(148,163,184,0.16)); border-radius: 14px; padding: 16px 14px 10px; }
        .chart-svg { width: 100%; height: 210px; display: block; overflow: visible; }
        .bar-group { cursor: pointer; }
        .bar-rect {
          transform-box: fill-box;
          transform-origin: center bottom;
          transition: opacity 0.16s ease, filter 0.16s ease;
        }
        .bar-rect.bar-anim {
          animation: barRise 0.52s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .bar-group:hover .bar-rect { opacity: 0.94; filter: brightness(1.18); }

        .chart-skeleton {
          height: 210px;
          display: flex; align-items: flex-end; gap: 6px;
          padding: 10px 2px 0;
        }
        .skel-bar {
          flex: 1; border-radius: 4px 4px 2px 2px;
          background: linear-gradient(90deg, rgba(148,163,184,0.1) 25%, rgba(148,163,184,0.24) 50%, rgba(148,163,184,0.1) 75%);
          background-size: 220% 100%;
          animation: shimmer 1.35s ease-in-out infinite;
        }
        .skel-line {
          display: inline-block; height: 10px; border-radius: 999px;
          background: linear-gradient(90deg, rgba(148,163,184,0.1) 25%, rgba(148,163,184,0.24) 50%, rgba(148,163,184,0.1) 75%);
          background-size: 220% 100%;
          animation: shimmer 1.35s ease-in-out infinite;
        }

        .chart-tooltip {
          position: absolute; top: 10px; left: 50%; transform: translate(-50%, 0);
          pointer-events: none; z-index: 5;
          background: rgba(15, 23, 34, 0.94);
          backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
          border: 1px solid rgba(60, 210, 165, 0.38);
          border-radius: 10px; padding: 8px 12px;
          box-shadow: 0 10px 28px rgba(0, 0, 0, 0.38);
          white-space: nowrap;
          animation: tooltipPop 0.16s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .chart-tooltip[hidden] { display: none; }
        .tt-label { display: flex; align-items: center; gap: 6px; font-size: 0.72rem; color: #94a3b8; }
        .tt-dot { width: 6px; height: 6px; border-radius: 50%; background: #3cd2a5; box-shadow: 0 0 6px rgba(60,210,165,0.75); }
        .tt-val { font-size: 0.92rem; font-weight: 700; color: #f1f5f9; margin-top: 2px; font-variant-numeric: tabular-nums; }
        .chart-axis { display: flex; justify-content: space-between; font-size: 0.72rem; color: var(--secondary-text-color); margin-top: 8px; font-variant-numeric: tabular-nums; }
        .chart-axis.all-labels { position: relative; display: block; height: 18px; margin-top: 8px; }
        .chart-axis.all-labels .ax-lbl { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; font-size: 0.65rem; letter-spacing: -0.01em; }
        .cycle-toggle {
          display: inline-flex; align-items: center;
          padding: 2px; border-radius: 999px;
          background: rgba(148,163,184,0.12);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.22));
        }
        .cycle-tog-btn {
          border: none; background: transparent; color: var(--secondary-text-color);
          font-family: inherit; font-size: 0.72rem; font-weight: 600;
          padding: 3px 9px; border-radius: 999px; cursor: pointer;
          transition: background 0.14s ease, color 0.14s ease;
        }
        .cycle-tog-btn.active {
          background: var(--card-background-color, #1e293b);
          color: var(--primary-text-color);
          box-shadow: 0 1px 3px rgba(0,0,0,0.14);
        }
        .cycle-compare {
          display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
          gap: 8px 14px; margin-bottom: 10px; padding: 9px 12px;
          border-radius: 12px;
          background: rgba(148,163,184,0.08);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.18));
          font-size: 0.76rem; font-variant-numeric: tabular-nums;
        }
        .cc-items { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; color: var(--secondary-text-color); }
        .cc-items strong { color: var(--primary-text-color); font-weight: 700; }
        .cc-diff {
          display: inline-flex; align-items: center; gap: 4px;
          padding: 2px 8px; border-radius: 999px;
          font-size: 0.71rem; font-weight: 700;
        }
        .cc-diff.close { background: rgba(16,185,129,0.14); color: #059669; }
        .cc-diff.gap { background: rgba(245,158,11,0.16); color: #d97706; }
        .date-trigger.static { cursor: default; }
        .date-trigger.static:hover { color: var(--primary-text-color); }
        .muted { font-size: 0.82rem; color: var(--secondary-text-color); }

        .health-strip {
          margin-top: 18px;
          background: linear-gradient(145deg, rgba(148,163,184,0.09) 0%, rgba(148,163,184,0.04) 100%);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.18));
          border-radius: 15px; padding: 13px 16px; cursor: pointer;
          transition: border-color 0.16s ease, background 0.16s ease, transform 0.12s ease;
        }
        .health-strip:hover { border-color: var(--mj-accent-2, rgba(78,156,255,0.42)); background: rgba(148,163,184,0.11); }
        .health-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
        .health-left { display: flex; align-items: center; gap: 11px; min-width: 0; }
        .status-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
        .status-dot.ok { background: var(--mj-ok, #3cd2a5); animation: statusPulse 2.4s ease-out infinite; }
        .status-dot.warn { background: #ffb020; animation: statusPulseWarn 2.4s ease-out infinite; }
        .health-title { font-size: 0.88rem; font-weight: 700; }
        .health-sub { font-size: 0.76rem; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
        .spark-dots { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; }
        .spark-dot { width: 9px; height: 9px; border-radius: 3px; transition: transform 0.14s ease, box-shadow 0.14s ease; }
        .spark-dot:hover { transform: scale(1.28); }
        .spark-dot.ok { background: var(--mj-ok, #3cd2a5); box-shadow: 0 0 0 2px var(--mj-ok-bg, rgba(60,210,165,0.18)); }
        .spark-dot.warn { background: #ffb020; box-shadow: 0 0 0 2px rgba(255,176,32,0.18); }
        .chev-btn {
          width: 28px; height: 28px; border-radius: 50%;
          display: inline-flex; align-items: center; justify-content: center;
          background: rgba(148,163,184,0.14);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.22));
          color: var(--primary-text-color);
          margin-left: 6px; flex-shrink: 0;
          transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), background 0.14s ease;
        }
        .health-strip:hover .chev-btn { background: rgba(148,163,184,0.24); }
        .chev-btn.open { transform: rotate(180deg); }

        .timeline {
          margin-top: 12px; padding-top: 12px;
          border-top: 1px solid var(--divider-color, rgba(148,163,184,0.16));
          max-height: 210px; overflow-y: auto;
        }
        .timeline.drawer-anim { animation: slideDown 0.22s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .timeline.drawer-anim .tl-item { animation: rowIn 0.24s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .timeline.drawer-anim .tl-item:nth-child(2) { animation-delay: 25ms; }
        .timeline.drawer-anim .tl-item:nth-child(3) { animation-delay: 50ms; }
        .timeline.drawer-anim .tl-item:nth-child(4) { animation-delay: 75ms; }
        .timeline.drawer-anim .tl-item:nth-child(5) { animation-delay: 100ms; }
        .timeline.drawer-anim .tl-item:nth-child(6) { animation-delay: 125ms; }
        .timeline.drawer-anim .tl-item:nth-child(n+7) { animation-delay: 145ms; }
        .tl-item { display: grid; grid-template-columns: 16px 1fr auto; gap: 10px; align-items: start; padding: 7px 6px; margin: 0 -6px; border-radius: 8px; position: relative; transition: background 0.14s ease; }
        .tl-item.clickable { cursor: pointer; }
        .tl-item.clickable:hover { background: rgba(148,163,184,0.1); }
        .detail-backdrop {
          position: fixed; inset: 0; z-index: 120;
          background: rgba(0,0,0,0.58);
          backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
          display: flex; align-items: center; justify-content: center;
          padding: 18px;
          animation: slideDown 0.16s ease both;
        }
        .detail-modal {
          width: 100%; max-width: 520px; max-height: 85vh;
          display: flex; flex-direction: column;
          background: var(--card-background-color, #161d26);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.24));
          border-radius: 16px;
          box-shadow: 0 24px 60px rgba(0,0,0,0.5);
          overflow: hidden;
        }
        .detail-head {
          display: flex; justify-content: space-between; align-items: center;
          padding: 14px 18px;
          border-bottom: 1px solid var(--divider-color, rgba(148,163,184,0.16));
        }
        .detail-head h3 { margin: 0; font-size: 1rem; font-weight: 700; }
        .detail-close {
          background: rgba(148,163,184,0.12); color: var(--primary-text-color);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.2));
          border-radius: 8px; padding: 5px 11px; font-size: 0.78rem; font-weight: 600; cursor: pointer;
        }
        .detail-close:hover { background: rgba(148,163,184,0.22); }
        .detail-body { padding: 16px 18px 20px; overflow-y: auto; }
        .detail-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 14px; }
        .detail-desc { font-size: 0.96rem; font-weight: 700; }
        .detail-sub { font-size: 0.78rem; color: var(--secondary-text-color); margin-top: 2px; }
        .detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 16px; }
        .detail-item {
          background: rgba(148,163,184,0.07);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.14));
          border-radius: 10px; padding: 9px 11px;
          display: flex; flex-direction: column; gap: 3px; font-size: 0.8rem;
        }
        .modal-chart-wrap {
          background: rgba(148,163,184,0.06);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.14));
          border-radius: 12px; padding: 12px 14px;
        }
        .modal-chart-title { font-size: 0.78rem; font-weight: 700; color: var(--secondary-text-color); margin-bottom: 10px; text-transform: uppercase; letter-spacing: 0.04em; }
        .modal-bars { display: flex; align-items: flex-end; gap: 10px; height: 140px; }
        .modal-bar-col { flex: 1; display: flex; flex-direction: column; align-items: center; height: 100%; justify-content: flex-end; gap: 5px; }
        .modal-bar-val { font-size: 0.72rem; font-weight: 600; color: var(--primary-text-color); font-variant-numeric: tabular-nums; }
        .modal-bar-track { width: 100%; flex: 1; display: flex; align-items: flex-end; }
        .modal-bar-fill {
          width: 100%; border-radius: 6px 6px 2px 2px;
          background: rgba(148,163,184,0.22);
          transform-origin: bottom;
          animation: barRise 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .modal-bar-fill.nz { background: linear-gradient(180deg, #3cd2a5, #4e9cff); }
        .modal-bar-lbl { font-size: 0.7rem; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; white-space: nowrap; }
        .tl-rail { display: flex; flex-direction: column; align-items: center; height: 100%; position: relative; }
        .tl-dot { width: 8px; height: 8px; border-radius: 50%; margin-top: 4px; z-index: 1; }
        .tl-dot.ok { background: #3cd2a5; }
        .tl-dot.warn { background: #ffb020; }
        .tl-line { position: absolute; top: 14px; bottom: -10px; width: 1.5px; background: var(--divider-color, rgba(148,163,184,0.25)); }
        .tl-item:last-child .tl-line { display: none; }
        .tl-date { font-size: 0.8rem; font-weight: 600; }
        .tl-meta { font-size: 0.72rem; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }

        .actions { display: flex; gap: 12px; margin-top: 18px; }
        button.act {
          flex: 1; background: rgba(78,156,255,0.14); color: var(--primary-text-color);
          border: 1px solid rgba(78,156,255,0.4); border-radius: 12px;
          padding: 12px 16px; font-size: 0.88rem; font-weight: 600; cursor: pointer;
          display: inline-flex; align-items: center; justify-content: center; gap: 8px;
          transition: background 0.16s ease, border-color 0.16s ease, transform 0.1s ease;
        }
        button.act:hover { background: rgba(78,156,255,0.24); }
        button.act:active { transform: scale(0.98); }
        button.act:disabled {
          opacity: 0.6; cursor: not-allowed;
          background: rgba(148,163,184,0.1);
          border-color: var(--divider-color, rgba(148,163,184,0.22));
        }
        button.act:disabled:hover { background: rgba(148,163,184,0.1); }
        button.act.secondary { background: rgba(148,163,184,0.08); border-color: var(--divider-color, rgba(148,163,184,0.25)); }
        button.act.secondary:hover { background: rgba(148,163,184,0.16); }
        .btn-spinner {
          width: 13px; height: 13px; border-radius: 50%;
          border: 2px solid rgba(255,255,255,0.25);
          border-top-color: currentColor;
          animation: spin 0.75s linear infinite;
          display: inline-block;
        }

        .toast {
          margin-top: 12px; padding: 11px 14px; border-radius: 12px;
          display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;
          font-size: 0.8rem; line-height: 1.4;
          border: 1px solid rgba(60,210,165,0.35);
          background: rgba(60,210,165,0.1);
          animation: slideDown 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .toast.warn {
          border-color: rgba(255,176,32,0.4);
          background: rgba(255,176,32,0.12);
        }
        .toast-title { font-weight: 700; color: var(--primary-text-color); }
        .toast-msg { color: var(--secondary-text-color); margin-top: 2px; font-size: 0.76rem; }
        .toast-close {
          background: transparent; border: none; color: var(--secondary-text-color);
          font-size: 1.05rem; line-height: 1; padding: 0 2px; cursor: pointer;
        }
        .toast-close:hover { color: var(--primary-text-color); }

        .bills {
          margin-top: 12px; max-height: 220px; overflow-y: auto;
          background: rgba(148,163,184,0.06);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.16));
          border-radius: 12px; padding: 2px 14px;
        }
        .bills.drawer-anim { animation: slideDown 0.22s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .bills.drawer-anim .bill-row { animation: rowIn 0.24s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .bills.drawer-anim .bill-row:nth-child(2) { animation-delay: 25ms; }
        .bills.drawer-anim .bill-row:nth-child(3) { animation-delay: 50ms; }
        .bills.drawer-anim .bill-row:nth-child(4) { animation-delay: 75ms; }
        .bills.drawer-anim .bill-row:nth-child(5) { animation-delay: 100ms; }
        .bills.drawer-anim .bill-row:nth-child(6) { animation-delay: 125ms; }
        .bills.drawer-anim .bill-row:nth-child(n+7) { animation-delay: 145ms; }
        .bill-row { display: flex; justify-content: space-between; align-items: center; padding: 9px 0; font-size: 0.84rem; border-top: 1px solid var(--divider-color, rgba(148,163,184,0.14)); }
        .bill-row:first-child { border-top: none; }
        .bill-links a { color: #4e9cff; text-decoration: none; font-weight: 600; margin-left: 14px; font-size: 0.8rem; cursor: pointer; }
        .bill-links a:hover { text-decoration: underline; }

        @media (prefers-reduced-motion: reduce) {
          *, *::before, *::after {
            animation-duration: 0.01ms !important;
            animation-iteration-count: 1 !important;
            transition-duration: 0.01ms !important;
          }
        }
        ha-card.no-intro { animation: none; }
        ha-card.no-intro .bar-fill { animation: none; }
        ha-card.no-intro .status-dot { animation: none; }
      </style>
      <ha-card class="${isFirstPaint ? "" : "no-intro"}">
        <div class="header">
          <div>
            <div class="card-title">${this._esc(this._config.title)}</div>
            <div class="card-sub">${meterNum ? `Meter ${this._esc(meterNum)}` : ""}${svcState !== "—" ? ` • ${this._esc(svcState)}` : ""}</div>
          </div>
          <div class="badges">
            ${outageOn ? `<span class="badge err tip-right" data-entity="${inOutage?.entity_id || ""}" data-tip="Active outage reported — click for history">${this._icon("alertTriangle", 12)}In Outage</span>` : `<span class="badge ok" data-entity="${inOutage?.entity_id || ""}" data-tip="No active outage — click for history">${this._icon("shieldCheck", 12)}Power OK</span>`}
            <span class="badge tip-right ${meterOk ? "ok" : "warn"}" data-entity="${meter?.entity_id || ""}" data-tip="${meterOk ? "Meter responded — click for history" : "Ping timed out (doesn't mean power is off)"}">${this._icon(meterOk ? "checkCircle" : "wifiOff", 12)}${this._esc(meterState)}</span>
          </div>
        </div>

        <div class="money-grid">
          <div class="box clickable-box" data-entity="${balance?.entity_id || ""}" title="View balance history">
            <div class="lbl">${this._icon("wallet", 12)}Balance Outstanding</div>
            <div class="val">${this._fmtMoney(balance?.state)}</div>
            <div class="hint">${dueStr ? `Due ${this._fmtDate(dueStr)}` : "No due date"}</div>
          </div>
          <div class="box clickable-box" data-entity="${curCharges?.entity_id || ""}" title="View cycle charges history">
            <div class="lbl">${this._icon("activity", 12)}Current Cycle</div>
            <div class="val">${this._fmtMoney(curCharges?.state)}</div>
            <div class="hint clickable-val" data-entity="${curUsage?.entity_id || ""}" title="View cycle usage history">${this._fmtKwh(curUsage?.state)} used so far</div>
          </div>
        </div>

        <div class="budget-sec">
          <div class="row">
            <span><strong>Cycle Budget</strong></span>
            <span class="clickable-val tip-right" data-entity="${budget?.entity_id || ""}" data-tip="${this._esc(budgetTip)}">${this._fmtMoney(curAmt)} / ${this._fmtMoney(effBudget)}${budgetLabelSuffix}</span>
          </div>
          <div class="bar-bg">
            <div class="bar-fill ${pct >= 100 ? "over" : ""}" style="width:${pct.toFixed(1)}%"></div>
            ${projPct > 0 ? `<div class="marker clickable-val" data-entity="${projBill?.entity_id || ""}" style="left:${projPct.toFixed(1)}%" data-tip="Projected: ${this._fmtMoney(projAmt)}"></div>` : ""}
          </div>
          <div class="stats">
            <span class="clickable-val" data-entity="${projBill?.entity_id || ""}" title="View projected bill history" style="display:inline-flex;align-items:center;gap:5px;">${this._icon("trendingUp", 13)}Projected: <strong>${this._fmtMoney(projAmt)}</strong></span>
            <span>${pct.toFixed(1)}% of budget</span>
          </div>
        </div>

        <div class="chart-head">
          <span class="chart-title">${this._icon("barChart", 16)}Usage Profile</span>
          <div class="chart-controls">
            <select class="interval-select" id="intervalSel" aria-label="Interval">
              ${["Hourly", "Daily", "Weekly", "Monthly", "Cycle"]
        .map((opt) => `<option value="${opt}" ${this._interval === opt ? "selected" : ""}>${opt}</option>`)
        .join("")}
            </select>
            ${
              this._interval === "Cycle"
                ? `<div class="cycle-toggle" role="group" aria-label="Cycle grouping">
                    <button type="button" class="cycle-tog-btn ${this._cycleGranularity === "Days" ? "active" : ""}" data-cycle-gran="Days">Days</button>
                    <button type="button" class="cycle-tog-btn ${this._cycleGranularity === "Weeks" ? "active" : ""}" data-cycle-gran="Weeks">Weeks</button>
                  </div>`
                : ""
            }
            <div class="date-pill-wrap">
              <div class="date-pill">
                <button class="nav-btn" id="btnPrev" title="Previous ${this._interval === "Monthly" ? "year" : this._interval === "Weekly" ? "week" : this._interval === "Cycle" ? "billing cycle" : "day"}">${this._icon("chevLeft", 15)}</button>
                <button class="date-trigger ${this._interval === "Cycle" ? "static" : ""}" id="dateTrigger" type="button" style="background:transparent;border:none;font-family:inherit;">
                  <span>${this._dateLabel()}</span>
                  ${this._interval === "Cycle" ? "" : this._icon("calendar", 13)}
                </button>
                <button class="nav-btn" id="btnNext" title="Next ${this._interval === "Monthly" ? "year" : this._interval === "Weekly" ? "week" : this._interval === "Cycle" ? "billing cycle" : "day"}">${this._icon("chevRight", 15)}</button>
              </div>
              ${this._interval === "Cycle" ? "" : this._buildCalendarPopoverHtml()}
            </div>
          </div>
        </div>

        <div class="chart-kpis">
          ${this._loading
        ? `<div class="kpi-left"><span class="skel-line" style="width:96px"></span><span class="skel-line" style="width:168px"></span></div>`
        : (() => {
            const totalCost =
              estRate > 0 && total > 0
                ? `JMD ${(total * estRate).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : "";
            const totalCostTip =
              totalCost
                ? `${total.toFixed(3)} kWh × JMD ${estRate.toFixed(2)}/kWh`
                : "";
            const peakShort =
              this._interval === "Hourly" && peak.label.includes("·")
                ? peak.label.split("·").pop().trim()
                : peak.label;
            return `<div class="kpi-left"><span>Total: <strong>${total.toFixed(3)} kWh</strong>${totalCost ? `<span class="total-cost" data-tip="${this._esc(totalCostTip)}">~${totalCost}</span>` : ""}</span><span>Peak: <strong>${peak.val.toFixed(3)} kWh</strong> (${peakShort})</span></div>${estRate > 0 ? `<span class="rate-pill tip-right" data-tip="${this._esc(rateTip)}">~JMD ${estRate.toFixed(2)}/kWh</span>` : ""}`;
          })()
      }
        </div>

        ${
          this._interval === "Cycle" && this._cycleOffset === 0 && !this._loading && curAmt > 0 && estRate > 0
            ? (() => {
                const compareKwh = curKwh > 0 ? curKwh : total;
                const estCycleAmt = compareKwh * estRate;
                const diff = estCycleAmt - curAmt;
                const pctDiff = (diff / curAmt) * 100;
                const isClose = Math.abs(pctDiff) <= 5;
                const sign = diff >= 0 ? "+" : "−";
                const absDiff = Math.abs(diff).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                const absPct = Math.abs(pctDiff).toFixed(1);
                return `<div class="cycle-compare">
                  <div class="cc-items">
                    <span>JPS Actual: <strong>${this._fmtMoney(curAmt)}</strong></span>
                    <span>Estimate: <strong>${this._fmtMoney(estCycleAmt)}</strong></span>
                    <span>${compareKwh.toFixed(2)} kWh</span>
                  </div>
                  <span class="cc-diff ${isClose ? "close" : "gap"}" title="Flat estimate vs JPS reported current-cycle charge">${sign}JMD ${absDiff} (${sign}${absPct}%)</span>
                </div>`;
              })()
            : ""
        }

        <div class="chart-box">${this._buildChartSvg(series, estRate)}</div>

        <div class="health-strip" id="healthStrip">
          <div class="health-top">
            <div class="health-left">
              <span class="status-dot ${checkOk ? "ok" : "warn"}"></span>
              <div>
                <div class="health-title">Last Check: ${latestCheck?.status || meterState}</div>
                <div class="health-sub">${latestCheck ? `${this._fmtDateTime(latestCheck.request_date)}${latestCheck.duration ? ` • Took ${latestCheck.duration}` : " • In progress…"}` : "No checks yet"}</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:6px">
              <div class="spark-dots">${dots}</div>
              <span class="chev-btn tip-right ${this._checksOpen ? "open" : ""}" data-tip="${this._checksOpen ? "Hide check history" : "View check history"}">${this._icon("chevDown", 17)}</span>
            </div>
          </div>
          ${this._checksOpen && checks.length
        ? `<div class="timeline ${animChecks ? "drawer-anim" : ""} ${this._closingChecks ? "drawer-closing" : ""}">${checks
          .map(
            (c) => `
                <div class="tl-item ${c.request_id ? "clickable" : ""}" ${c.request_id ? `data-req-id="${this._esc(c.request_id)}" data-req-date="${this._esc(c.request_date || "")}" title="Click to view check details"` : ""}>
                  <div class="tl-rail">
                    <span class="tl-dot ${(c.status || "").toLowerCase() === "available" ? "ok" : "warn"}"></span>
                    <span class="tl-line"></span>
                  </div>
                  <div>
                    <div class="tl-date">${this._fmtDateTime(c.request_date)}</div>
                    <div class="tl-meta">Meter ${this._esc(c.meter_number || "—")} • ${c.duration ? `Took ${this._esc(c.duration)}` : "In progress…"}</div>
                  </div>
                  <span class="badge tip-left ${(c.status || "").toLowerCase() === "available" ? "ok" : "warn"}" data-tip="${(c.status || "").toLowerCase() === "available" ? "Meter responded to ping" : "Ping timed out (doesn't mean power is off)"}">${this._esc(c.status || "—")}</span>
                </div>`
          )
          .join("")}</div>`
        : ""
      }
        </div>

        <div class="actions">
          ${checkBtn ? `<button class="act" id="btnCheck" ${checkInProgress ? `disabled title="${this._esc(checkDisabledMsg)}"` : ""}>${checkInProgress ? `<span class="btn-spinner"></span>` : this._icon("radar", 15)}${this._checking ? "Checking…" : checkInProgress ? "Check In Progress…" : "Check Meter Status"}</button>` : ""}
          ${this._config.show_bills && bills.length ? `<button class="act secondary" id="btnBills">${this._icon("fileText", 15)}${this._billsOpen ? "Hide" : "Show"} Bills (${bills.length})</button>` : ""}
        </div>

        ${this._toast
        ? `<div class="toast ${this._toast.type === "warn" ? "warn" : ""}" role="status">
                <div>
                  <div class="toast-title">${this._esc(this._toast.title)}</div>
                  ${this._toast.msg ? `<div class="toast-msg">${this._esc(this._toast.msg)}</div>` : ""}
                </div>
                <button class="toast-close" id="toastClose" aria-label="Dismiss">&times;</button>
              </div>`
        : ""
      }

        ${this._billsOpen && bills.length
        ? `<div class="bills ${animBills ? "drawer-anim" : ""} ${this._closingBills ? "drawer-closing" : ""}">${bills
          .map(
            (b) => `
                <div class="bill-row">
                  <span>${this._fmtDate(b.billDate)}</span>
                  <span class="bill-links">
                    ${(b.billPdfURL || b.billImageUrl) ? `<button class="quick-view-btn" data-qv-date="${this._esc(b.billDate || "")}" data-qv-pdf="${this._esc(b.billPdfURL || "")}" data-qv-img="${this._esc(b.billImageUrl || "")}" title="Quick view bill">${this._icon("eye", 12)}Quick View</button>` : ""}
                    ${b.billPdfURL ? `<a href="${b.billPdfURL}" target="_blank" rel="noopener">PDF${this._icon("extLink", 11)}</a>` : ""}
                    ${b.billImageUrl ? `<a href="${b.billImageUrl}" target="_blank" rel="noopener">Image${this._icon("extLink", 11)}</a>` : ""}
                  </span>
                </div>`
          )
          .join("")}</div>`
        : ""
      }
      </ha-card>
      ${this._buildDetailModalHtml()}
      ${this._buildBillModalHtml()}
    `;

    this.shadowRoot.querySelectorAll("[data-entity]").forEach((el) => {
      const eid = el.getAttribute("data-entity");
      if (!eid) return;
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        this._openMoreInfo(eid);
      });
    });

    this.shadowRoot.querySelectorAll(".tl-item[data-req-id]").forEach((row) => {
      row.addEventListener("click", (e) => {
        e.stopPropagation();
        this._openCheckDetails(
          accountNumber,
          row.getAttribute("data-req-id"),
          row.getAttribute("data-req-date")
        );
      });
    });

    const detailBackdrop = this.shadowRoot.getElementById("detailBackdrop");
    if (detailBackdrop) {
      detailBackdrop.addEventListener("click", (e) => {
        if (e.target === detailBackdrop) this._closeCheckDetails();
      });
    }
    const detailClose = this.shadowRoot.getElementById("detailClose");
    if (detailClose) {
      detailClose.addEventListener("click", () => this._closeCheckDetails());
    }

    this.shadowRoot.querySelectorAll(".quick-view-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this._openBillModal(
          btn.getAttribute("data-qv-date"),
          btn.getAttribute("data-qv-pdf"),
          btn.getAttribute("data-qv-img"),
          "image"
        );
      });
    });
    const billBackdrop = this.shadowRoot.getElementById("billBackdrop");
    if (billBackdrop) {
      billBackdrop.addEventListener("click", (e) => {
        if (e.target === billBackdrop) this._closeBillModal();
      });
    }
    const billClose = this.shadowRoot.getElementById("billClose");
    if (billClose) {
      billClose.addEventListener("click", () => this._closeBillModal());
    }
    this.shadowRoot.querySelectorAll(".bill-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        if (!this._billModal) return;
        this._billModal.mode = tab.getAttribute("data-bill-mode");
        this._render();
      });
    });

    const newTl = this.shadowRoot.querySelector(".timeline");
    if (newTl && prevTimelineScroll) newTl.scrollTop = prevTimelineScroll;
    const newBills = this.shadowRoot.querySelector(".bills");
    if (newBills && prevBillsScroll) newBills.scrollTop = prevBillsScroll;

    const tt = this.shadowRoot.getElementById("chartTooltip");
    const ttLabel = this.shadowRoot.getElementById("ttLabelText");
    const ttVal = this.shadowRoot.getElementById("ttValText");
    const ttCost = this.shadowRoot.getElementById("ttCostText");
    const ttNote = this.shadowRoot.getElementById("ttNoteText");
    if (tt && ttLabel && ttVal) {
      this.shadowRoot.querySelectorAll(".bar-group").forEach((g) => {
        g.addEventListener("mouseenter", () => {
          ttLabel.textContent = g.dataset.label || "";
          ttVal.textContent = g.dataset.val || "";
          if (ttCost) {
            if (g.dataset.cost) {
              ttCost.textContent = g.dataset.cost;
              ttCost.hidden = false;
            } else {
              ttCost.hidden = true;
            }
          }
          if (ttNote) {
            if (g.dataset.note) {
              ttNote.textContent = g.dataset.note;
              ttNote.classList.toggle("pend", g.dataset.pending === "1");
              ttNote.hidden = false;
            } else {
              ttNote.hidden = true;
            }
          }
          const xPct = Math.min(82, Math.max(18, Number(g.dataset.x || 50)));
          tt.style.left = `${xPct}%`;
          tt.hidden = false;
        });
        g.addEventListener("mouseleave", () => {
          tt.hidden = true;
        });
      });
    }

    const sel = this.shadowRoot.getElementById("intervalSel");
    if (sel) {
      sel.addEventListener("change", (e) => {
        this._interval = e.target.value;
        this._calOpen = false;
        if (this._interval === "Cycle") this._cycleOffset = 0;
        this._liveSeries = null;
        this._lastFetchKey = "";
        this._fetchLiveSeries(accountNumber);
      });
    }
    this.shadowRoot.querySelectorAll("[data-cycle-gran]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextGran = btn.dataset.cycleGran;
        if (nextGran && nextGran !== this._cycleGranularity) {
          this._cycleGranularity = nextGran;
          if (this._cycleRawItems) {
            this._liveSeries = this._normalizeSeries(this._cycleRawItems, "Cycle", this._date);
          } else {
            this._liveSeries = null;
          }
          this._render();
        }
      });
    });
    const prev = this.shadowRoot.getElementById("btnPrev");
    if (prev) {
      prev.addEventListener("click", () => {
        this._slideDir = -1;
        if (this._interval === "Cycle") {
          this._cycleOffset -= 1;
          this._cycleRawItems = null;
        } else {
          this._date = this._shiftDate(this._date, this._interval, -1);
          this._calYear = Number(this._date.slice(0, 4));
          this._calMonth = Number(this._date.slice(5, 7)) - 1;
        }
        this._calOpen = false;
        this._fetchLiveSeries(accountNumber);
      });
    }
    const next = this.shadowRoot.getElementById("btnNext");
    if (next) {
      next.addEventListener("click", () => {
        this._slideDir = 1;
        if (this._interval === "Cycle") {
          this._cycleOffset += 1;
          this._cycleRawItems = null;
        } else {
          this._date = this._shiftDate(this._date, this._interval, 1);
          this._calYear = Number(this._date.slice(0, 4));
          this._calMonth = Number(this._date.slice(5, 7)) - 1;
        }
        this._calOpen = false;
        this._fetchLiveSeries(accountNumber);
      });
    }
    const dateTrigger = this.shadowRoot.getElementById("dateTrigger");
    if (dateTrigger && this._interval !== "Cycle") {
      dateTrigger.addEventListener("click", (e) => {
        e.stopPropagation();
        this._calOpen = !this._calOpen;
        if (this._calOpen) {
          this._calYear = Number(this._date.slice(0, 4));
          this._calMonth = Number(this._date.slice(5, 7)) - 1;
        }
        this._render();
      });
    }
    const calPopover = this.shadowRoot.getElementById("calPopover");
    if (calPopover) {
      calPopover.addEventListener("click", (e) => e.stopPropagation());
      const calPrev = this.shadowRoot.getElementById("calPrev");
      if (calPrev) {
        calPrev.addEventListener("click", () => {
          this._calMonth -= 1;
          if (this._calMonth < 0) { this._calMonth = 11; this._calYear -= 1; }
          this._render();
        });
      }
      const calNext = this.shadowRoot.getElementById("calNext");
      if (calNext) {
        calNext.addEventListener("click", () => {
          this._calMonth += 1;
          if (this._calMonth > 11) { this._calMonth = 0; this._calYear += 1; }
          this._render();
        });
      }
      calPopover.querySelectorAll("[data-cal-date]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const chosen = btn.getAttribute("data-cal-date");
          if (!chosen) return;
          this._slideDir = chosen < this._date ? -1 : chosen > this._date ? 1 : 0;
          this._date = chosen;
          this._calYear = Number(chosen.slice(0, 4));
          this._calMonth = Number(chosen.slice(5, 7)) - 1;
          this._calOpen = false;
          this._fetchLiveSeries(accountNumber);
        });
      });
      this.shadowRoot.addEventListener(
        "click",
        () => {
          if (this._calOpen) {
            this._calOpen = false;
            this._render();
          }
        },
        { once: true }
      );
    }
    const strip = this.shadowRoot.getElementById("healthStrip");
    if (strip) {
      strip.addEventListener("click", () => {
        if (this._checksOpen) {
          if (this._closingChecks) return;
          this._closingChecks = true;
          this.shadowRoot.querySelector(".timeline")?.classList.add("drawer-closing");
          setTimeout(() => {
            this._closingChecks = false;
            this._checksOpen = false;
            this._render();
          }, 190);
        } else {
          this._checksOpen = true;
          this._animDrawer = "checks";
          this._render();
        }
      });
    }
    const toastClose = this.shadowRoot.getElementById("toastClose");
    if (toastClose) {
      toastClose.addEventListener("click", () => this._dismissToast());
    }
    const btnCheck = this.shadowRoot.getElementById("btnCheck");
    if (btnCheck && checkBtn && !checkInProgress) {
      btnCheck.addEventListener("click", async () => {
        this._checking = true;
        this._render();
        try {
          await this._hass.callService("button", "press", { entity_id: checkBtn.entity_id });
          this._showToast(
            "ok",
            "Meter status check sent",
            "Once the results are available, a notification will be sent to your device."
          );
        } catch (err) {
          const msg =
            err?.message ||
            "A meter status check is already in progress or could not be sent.";
          this._showToast("warn", "Could not start meter check", msg);
        } finally {
          this._checking = false;
          this._render();
        }
      });
    }
    const btnBills = this.shadowRoot.getElementById("btnBills");
    if (btnBills) {
      btnBills.addEventListener("click", () => {
        if (this._billsOpen) {
          if (this._closingBills) return;
          this._closingBills = true;
          this.shadowRoot.querySelector(".bills")?.classList.add("drawer-closing");
          setTimeout(() => {
            this._closingBills = false;
            this._billsOpen = false;
            this._render();
          }, 190);
        } else {
          this._billsOpen = true;
          this._animDrawer = "bills";
          this._render();
        }
      });
    }
  }
}

if (!customElements.get("myjps-card")) {
  customElements.define("myjps-card", MyJPSCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "myjps-card",
  name: "MyJPS Card",
  description:
    "Shows JPS account status, balance, due date, cycle budget, live Hourly/Daily/Weekly/Monthly usage chart, meter check timeline, and bill PDFs.",
});
