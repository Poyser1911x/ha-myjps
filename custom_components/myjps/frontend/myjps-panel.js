/**
 * Built-in MyJPS Sidebar Panel for Home Assistant (v1.7.0)
 *
 * Automatically discovers every MyJPS account from `hass.states` and renders
 * a responsive dashboard grid of <myjps-card> components with live outage &
 * notification summary chips.
 */

import "./myjps-card.js?v=1.7.0";

class MyJPSPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._cards = new Map();
    this._initialized = false;
    this._lastChipsHtml = "";
    this._alertsOpen = false;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._initialized) {
      this._initLayout();
      this._initialized = true;
    }
    this._updateSummary();
    this._syncCards();
  }

  set narrow(narrow) {
    this._narrow = narrow;
  }

  _discoverAccounts() {
    const found = [];
    const states = this._hass?.states || {};
    for (const [eid, st] of Object.entries(states)) {
      if (
        eid.startsWith("sensor.") &&
        eid.endsWith("_service_status") &&
        st?.attributes?.account_number
      ) {
        const prefix = eid.replace(/_service_status$/, "");
        const acctNum = String(st.attributes.account_number);
        const meterNum = st.attributes.meter_number ? `Meter ${st.attributes.meter_number}` : "";
        const friendly = (st.attributes.friendly_name || "").replace(/\s*Service Status$/i, "").trim();
        found.push({
          prefix,
          accountNumber: acctNum,
          title: friendly || `JPS Account ${acctNum}`,
          subtitle: meterNum,
        });
      }
    }
    found.sort((a, b) => a.accountNumber.localeCompare(b.accountNumber));
    return found;
  }

  _initLayout() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          min-height: 100vh;
          background: var(--primary-background-color, #0f1419);
          color: var(--primary-text-color, #e6edf3);
          font-family: var(--paper-font-body1_-_font-family, system-ui, sans-serif);
        }
        @keyframes modalFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes modalPop {
          from { opacity: 0; transform: translateY(-10px) scale(0.97); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .topbar {
          position: sticky; top: 0; z-index: 10;
          display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
          gap: 12px;
          padding: 16px 36px;
          background: var(--app-header-background-color, var(--card-background-color, #161d26));
          border-bottom: 1px solid var(--divider-color, rgba(148,163,184,0.16));
        }
        .brand { display: flex; align-items: center; gap: 10px; }
        .brand h1 { margin: 0; font-size: 1.32rem; font-weight: 700; letter-spacing: -0.02em; }
        .brand .sub { font-size: 0.82rem; color: var(--secondary-text-color); }
        .chips { display: flex; flex-wrap: wrap; gap: 10px; }
        .chip {
          display: inline-flex; align-items: center; gap: 6px;
          padding: 7px 14px; border-radius: 999px;
          background: rgba(148,163,184,0.1);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.2));
          font-size: 0.8rem; font-weight: 600;
          color: var(--primary-text-color);
        }
        button.chip { cursor: pointer; font-family: inherit; transition: filter 0.14s ease, transform 0.1s ease; }
        button.chip:hover { filter: brightness(1.18); }
        button.chip:active { transform: scale(0.96); }
        .chip strong { color: var(--primary-text-color); }
        .chip.warn { background: rgba(255,176,32,0.14); border-color: rgba(255,176,32,0.35); color: #ffb020; }
        .chip.ok { background: rgba(60,210,165,0.14); border-color: rgba(60,210,165,0.35); color: #3cd2a5; }
        .alerts-backdrop {
          position: fixed; inset: 0; z-index: 100;
          background: rgba(0, 0, 0, 0.55);
          backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
          display: flex; align-items: flex-start; justify-content: center;
          padding: 72px 16px 24px;
          animation: modalFadeIn 0.18s ease both;
        }
        .alerts-backdrop[hidden] { display: none; }
        .alerts-modal {
          width: 100%; max-width: 560px; max-height: 75vh;
          display: flex; flex-direction: column;
          background: var(--card-background-color, #161d26);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.22));
          border-radius: 16px;
          box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
          overflow: hidden;
          animation: modalPop 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .alerts-head {
          display: flex; justify-content: space-between; align-items: center;
          padding: 14px 18px;
          border-bottom: 1px solid var(--divider-color, rgba(148,163,184,0.16));
        }
        .alerts-head h2 { margin: 0; font-size: 1rem; font-weight: 700; }
        .alerts-close {
          background: rgba(148,163,184,0.12); color: var(--primary-text-color);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.2));
          border-radius: 8px; padding: 4px 10px; font-size: 0.78rem; font-weight: 600;
          cursor: pointer;
        }
        .alerts-close:hover { background: rgba(148,163,184,0.22); }
        .alerts-list { overflow-y: auto; padding: 8px 18px 16px; }
        .alert-item {
          padding: 11px 12px; margin-top: 8px; border-radius: 12px;
          background: rgba(148,163,184,0.06);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.14));
        }
        .alert-item.unread {
          background: rgba(255,176,32,0.08);
          border-color: rgba(255,176,32,0.35);
        }
        .alert-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .alert-title { font-size: 0.84rem; font-weight: 700; }
        .alert-badge {
          font-size: 0.66rem; font-weight: 700; padding: 2px 7px; border-radius: 999px;
          background: rgba(255,176,32,0.18); color: #ffb020; white-space: nowrap;
        }
        .alert-msg { font-size: 0.79rem; color: var(--secondary-text-color); margin-top: 4px; line-height: 1.4; }
        .alert-foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 7px; }
        .alert-date { font-size: 0.7rem; color: var(--secondary-text-color); opacity: 0.8; font-variant-numeric: tabular-nums; }
        .mark-read-btn {
          background: rgba(255,176,32,0.14); color: #ffb020;
          border: 1px solid rgba(255,176,32,0.38);
          border-radius: 999px; padding: 3px 10px;
          font-size: 0.7rem; font-weight: 600; cursor: pointer;
          transition: background 0.14s ease, transform 0.1s ease;
        }
        .mark-read-btn:hover { background: rgba(255,176,32,0.24); }
        .mark-read-btn:active { transform: scale(0.95); }
        .mark-read-btn:disabled { opacity: 0.55; cursor: wait; }
        .alert-item.unread { cursor: pointer; }
        .wrap {
          max-width: 1840px; margin: 0 auto; padding: 28px 36px;
        }
        .grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(460px, 1fr));
          gap: 28px;
          align-items: start;
        }
        @media (max-width: 900px) {
          .topbar { padding: 14px 18px; }
          .wrap { padding: 18px; }
          .grid { grid-template-columns: 1fr; gap: 18px; }
        }
        .empty {
          padding: 40px 20px; text-align: center;
          color: var(--secondary-text-color);
          background: var(--card-background-color, #161d26);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.16));
          border-radius: 14px;
        }
      </style>
      <div class="topbar">
        <div class="brand">
          <div>
            <h1>MyJPS Energy Dashboard</h1>
            <div class="sub">Auto-discovered accounts, live usage, billing &amp; meter checks</div>
          </div>
        </div>
        <div class="chips" id="chips"></div>
      </div>
      <div class="wrap">
        <div class="grid" id="grid"></div>
      </div>
      <div class="alerts-backdrop" id="alertsBackdrop" hidden>
        <div class="alerts-modal" role="dialog" aria-label="MyJPS Alerts">
          <div class="alerts-head">
            <h2>MyJPS Alerts</h2>
            <button class="alerts-close" id="alertsClose">Close</button>
          </div>
          <div class="alerts-list" id="alertsList"></div>
        </div>
      </div>
    `;
    const backdrop = this.shadowRoot.getElementById("alertsBackdrop");
    const closeBtn = this.shadowRoot.getElementById("alertsClose");
    if (backdrop) {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) this._toggleAlerts(false);
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener("click", () => this._toggleAlerts(false));
    }
  }

  _esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  _fmtAlertDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return `${d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })} · ${d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    })}`;
  }

  _toggleAlerts(open) {
    this._alertsOpen = open;
    const backdrop = this.shadowRoot.getElementById("alertsBackdrop");
    if (!backdrop) return;
    if (open) {
      this._renderAlertsList();
      backdrop.hidden = false;
    } else {
      backdrop.hidden = true;
    }
  }

  _renderAlertsList() {
    const listEl = this.shadowRoot.getElementById("alertsList");
    if (!listEl) return;
    const unreadEntity = this._hass?.states?.["sensor.jps_notifications_unread_notifications"];
    const items = unreadEntity?.attributes?.notifications || [];
    if (!items.length) {
      listEl.innerHTML = `<div class="alert-msg" style="padding:18px 0;text-align:center;">No notifications found.</div>`;
      return;
    }
    listEl.innerHTML = items
      .map((n) => {
        const isUnread = String(n.state || "").toLowerCase() === "unread";
        const key = n.notificationKey || "";
        return `
          <div class="alert-item ${isUnread ? "unread" : ""}" ${isUnread && key ? `data-notif-key="${this._esc(key)}" title="Click to mark as read"` : ""}>
            <div class="alert-top">
              <span class="alert-title">${this._esc(n.title || "Notification")}</span>
              ${isUnread ? `<span class="alert-badge">Unread</span>` : ""}
            </div>
            <div class="alert-msg">${this._esc(n.message || "")}</div>
            <div class="alert-foot">
              <span class="alert-date">${this._fmtAlertDate(n.dateSent)}</span>
              ${isUnread && key ? `<button class="mark-read-btn" data-mark-key="${this._esc(key)}">Mark as read</button>` : ""}
            </div>
          </div>
        `;
      })
      .join("");

    const markRead = async (key, btn) => {
      if (!key || !this._hass) return;
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Marking…";
      }
      try {
        await this._hass.callService("myjps", "mark_notification_read", {
          notification_key: key,
        });
        const card = listEl.querySelector(`[data-notif-key="${key}"]`);
        if (card) {
          card.classList.remove("unread");
          card.removeAttribute("data-notif-key");
          card.removeAttribute("title");
          card.querySelector(".alert-badge")?.remove();
          card.querySelector(".mark-read-btn")?.remove();
        }
      } catch (_err) {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Retry";
        }
      }
    };

    listEl.querySelectorAll(".mark-read-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        markRead(btn.getAttribute("data-mark-key"), btn);
      });
    });
    listEl.querySelectorAll(".alert-item.unread[data-notif-key]").forEach((row) => {
      row.addEventListener("click", () => {
        const key = row.getAttribute("data-notif-key");
        const btn = row.querySelector(".mark-read-btn");
        markRead(key, btn);
      });
    });
  }

  _updateSummary() {
    const chipsEl = this.shadowRoot.getElementById("chips");
    if (!chipsEl) return;
    const states = this._hass?.states || {};
    const outages = states["sensor.jps_grid_outages_active_outages"];
    const affected = states["sensor.jps_grid_outages_customers_affected"];
    const unread = states["sensor.jps_notifications_unread_notifications"];

    const parts = [];
    if (outages && outages.state !== "unknown") {
      const cnt = Number(outages.state || 0);
      parts.push(
        `<button class="chip ${cnt > 0 ? "warn" : "ok"}" id="btnOutages" title="View outage history">Grid Outages: <strong>${cnt}</strong>${affected && affected.state !== "unknown" ? ` (${Number(affected.state).toLocaleString()} affected)` : ""}</button>`
      );
    }
    if (unread && unread.state !== "unknown") {
      const u = Number(unread.state || 0);
      parts.push(
        `<button class="chip ${u > 0 ? "warn" : ""}" id="btnAlerts" title="View notifications">Unread Alerts: <strong>${u}</strong></button>`
      );
    }
    const html = parts.join("");
    if (html === this._lastChipsHtml) return;
    this._lastChipsHtml = html;
    chipsEl.innerHTML = html;
    const btnOutages = this.shadowRoot.getElementById("btnOutages");
    if (btnOutages) {
      btnOutages.addEventListener("click", () => {
        this.dispatchEvent(
          new CustomEvent("hass-more-info", {
            detail: { entityId: "sensor.jps_grid_outages_active_outages" },
            bubbles: true,
            composed: true,
          })
        );
      });
    }
    const btnAlerts = this.shadowRoot.getElementById("btnAlerts");
    if (btnAlerts) {
      btnAlerts.addEventListener("click", () => this._toggleAlerts(true));
    }
    if (this._alertsOpen) this._renderAlertsList();
  }

  _syncCards() {
    const grid = this.shadowRoot.getElementById("grid");
    if (!grid) return;
    const accounts = this._discoverAccounts();

    if (!accounts.length) {
      grid.innerHTML = `<div class="empty">No MyJPS accounts found yet. Make sure the integration is configured under <strong>Settings → Devices &amp; Services</strong>.</div>`;
      return;
    }

    const activeKeys = new Set(accounts.map((a) => a.prefix));
    for (const [k, el] of this._cards.entries()) {
      if (!activeKeys.has(k)) {
        el.remove();
        this._cards.delete(k);
      }
    }

    if (grid.querySelector(".empty")) {
      grid.innerHTML = "";
    }

    for (const acct of accounts) {
      let card = this._cards.get(acct.prefix);
      if (!card) {
        card = document.createElement("myjps-card");
        card.setConfig({
          title: acct.title,
          account_prefix: acct.prefix,
          account_number: acct.accountNumber,
          show_bills: true,
        });
        this._cards.set(acct.prefix, card);
        grid.appendChild(card);
      }
      card.hass = this._hass;
    }
  }
}

if (!customElements.get("myjps-panel")) {
  customElements.define("myjps-panel", MyJPSPanel);
}
