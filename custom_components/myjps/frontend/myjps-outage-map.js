/**
 * MyJPS Live Islandwide Outage Map Card (v2.6.1)
 *
 * Plots active JPS outages from the integration's active outages sensor
 * (free Esri ArcGIS tiles via Leaflet — zero API key required).
 */

const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LIGHT_TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
const DARK_TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";

function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (window._myjpsLeafletPromise) return window._myjpsLeafletPromise;
  window._myjpsLeafletPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = LEAFLET_JS;
    script.async = true;
    script.onload = () => resolve(window.L);
    script.onerror = (e) => reject(e);
    document.head.appendChild(script);
  });
  return window._myjpsLeafletPromise;
}

class MyJPSOutageMap extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._map = null;
    this._tileLayer = null;
    this._layerGroup = null;
    this._markers = {};
    this._lastSig = "";
    this._leafletReady = false;
    this._isDark = false;
  }

  connectedCallback() {
    this._renderShell();
    this._initMap();
  }

  disconnectedCallback() {
    if (this._map) {
      this._map.remove();
      this._map = null;
    }
  }

  set isDark(val) {
    const next = Boolean(val);
    if (this._isDark !== next) {
      this._isDark = next;
      if (this._tileLayer && window.L) {
        this._tileLayer.setUrl(next ? DARK_TILES : LIGHT_TILES);
      }
    }
  }

  _findOutageEntity(hass) {
    const states = hass?.states || {};
    if (states["sensor.jps_grid_outages_active_outages"]) {
      return states["sensor.jps_grid_outages_active_outages"];
    }
    for (const [eid, ent] of Object.entries(states)) {
      if (eid.startsWith("sensor.") && eid.includes("active_outages") && Array.isArray(ent?.attributes?.outages)) {
        return ent;
      }
    }
    for (const [eid, ent] of Object.entries(states)) {
      if (eid.startsWith("sensor.") && eid.includes("outage") && Array.isArray(ent?.attributes?.outages)) {
        return ent;
      }
    }
    return null;
  }

  set hass(hass) {
    this._hass = hass;
    const outageEnt = this._findOutageEntity(hass);
    const outages = outageEnt?.attributes?.outages || [];
    const sig = outages
      .map((o) => `${o.outage_number}|${o.total_customers_affected}|${o.outage_status}|${o.estimated_restoration_date}`)
      .join(";");
    if (sig === this._lastSig && this._leafletReady) return;
    this._lastSig = sig;
    this._updateOutages(outages);
  }

  _esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  _renderShell() {
    this.shadowRoot.innerHTML = `
      <link rel="stylesheet" href="${LEAFLET_CSS}" />
      <style>
        :host { display: block; margin-top: 24px; }
        * { box-sizing: border-box; }
        .card {
          background: var(--card-background-color, #ffffff);
          border: 1px solid var(--divider-color, rgba(27,40,69,0.12));
          border-radius: 20px;
          overflow: hidden;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.08);
          color: var(--primary-text-color);
        }
        .head {
          display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
          gap: 10px; padding: 16px 22px;
          border-bottom: 1px solid var(--divider-color, rgba(148,163,184,0.16));
        }
        .title { font-size: 1.05rem; font-weight: 800; letter-spacing: -0.015em; }
        .sub { font-size: 0.78rem; color: var(--secondary-text-color); margin-top: 2px; }
        .pill {
          display: inline-flex; align-items: center; gap: 6px;
          padding: 5px 12px; border-radius: 999px; font-size: 0.78rem; font-weight: 700;
          border: 1px solid var(--divider-color, rgba(148,163,184,0.22));
          background: rgba(148,163,184,0.1);
          font-variant-numeric: tabular-nums;
        }
        .pill.ok { background: rgba(16,185,129,0.12); border-color: rgba(16,185,129,0.3); color: #059669; }
        .pill.warn { background: rgba(245,158,11,0.14); border-color: rgba(245,158,11,0.38); color: #b45309; }

        .body { display: grid; grid-template-columns: 330px 1fr; min-height: 460px; }
        .sidebar {
          border-right: 1px solid var(--divider-color, rgba(148,163,184,0.16));
          max-height: 460px; overflow-y: auto; padding: 12px;
          display: flex; flex-direction: column; gap: 8px;
        }
        .empty { padding: 28px 14px; text-align: center; font-size: 0.84rem; color: var(--secondary-text-color); line-height: 1.5; }
        .item {
          padding: 11px 12px; border-radius: 12px;
          border: 1px solid var(--divider-color, rgba(148,163,184,0.18));
          background: rgba(148,163,184,0.05);
          cursor: pointer; transition: border-color 0.15s ease, background 0.15s ease;
        }
        .item:hover, .item.active {
          border-color: var(--mj-accent-2, #00aeef);
          background: rgba(0, 174, 239, 0.08);
        }
        .it-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px; }
        .it-name { font-size: 0.86rem; font-weight: 700; }
        .badge {
          font-size: 0.64rem; font-weight: 800; padding: 2px 7px; border-radius: 999px;
          text-transform: uppercase; letter-spacing: 0.03em; flex-shrink: 0;
        }
        .badge.unplanned { background: rgba(239,68,68,0.15); color: #dc2626; }
        .badge.planned { background: rgba(245,158,11,0.18); color: #b45309; }
        .it-meta { font-size: 0.74rem; color: var(--secondary-text-color); line-height: 1.45; font-variant-numeric: tabular-nums; }
        .it-meta strong { color: var(--primary-text-color); }

        #map { width: 100%; height: 460px; z-index: 1; background: rgba(148,163,184,0.12); }
        .pin {
          display: flex; align-items: center; justify-content: center;
          border-radius: 50%; color: #fff; font-weight: 800; font-size: 0.7rem;
          border: 2.5px solid #fff;
          box-shadow: 0 3px 10px rgba(0,0,0,0.32);
        }
        .pin.unplanned { background: #ef4444; }
        .pin.planned { background: #f59e0b; }
        .pin.home { background: #00aeef; }

        @media (max-width: 900px) {
          .body { grid-template-columns: 1fr; }
          .sidebar { border-right: none; border-bottom: 1px solid var(--divider-color, rgba(148,163,184,0.16)); max-height: 240px; }
          #map { height: 360px; }
        }
      </style>

      <div class="card">
        <div class="head">
          <div>
            <div class="title">Live Islandwide Outage Map</div>
            <div class="sub">Real-time JPS outage feed · Click any outage to focus (also synced to Home Assistant Map)</div>
          </div>
          <span class="pill ok" id="summaryPill">0 active outages</span>
        </div>
        <div class="body">
          <div class="sidebar" id="outageList">
            <div class="empty">Loading outage feed…</div>
          </div>
          <div id="map"></div>
        </div>
      </div>
    `;
  }

  async _initMap() {
    try {
      const L = await loadLeaflet();
      const mapEl = this.shadowRoot?.getElementById("map");
      if (!mapEl || this._map) return;
      this._map = L.map(mapEl, { zoomControl: true }).setView([18.12, -77.28], 9);
      this._tileLayer = L.tileLayer(this._isDark ? DARK_TILES : LIGHT_TILES, {
        attribution: "Tiles &copy; Esri",
        maxZoom: 19,
      }).addTo(this._map);
      this._layerGroup = L.layerGroup().addTo(this._map);
      this._leafletReady = true;
      const outages = this._findOutageEntity(this._hass)?.attributes?.outages || [];
      this._updateOutages(outages);
      setTimeout(() => this._map?.invalidateSize(), 200);
    } catch (_err) {
      const listEl = this.shadowRoot?.getElementById("outageList");
      if (listEl) {
        listEl.innerHTML = `<div class="empty">Map tiles could not load (offline or blocked). Active outages still appear on Home Assistant's built-in Map.</div>`;
      }
    }
  }

  _updateOutages(outages) {
    const listEl = this.shadowRoot?.getElementById("outageList");
    const pillEl = this.shadowRoot?.getElementById("summaryPill");
    if (!listEl || !pillEl) return;

    const totalCust = outages.reduce((s, o) => s + Number(o.total_customers_affected || 0), 0);
    if (!outages.length) {
      pillEl.className = "pill ok";
      pillEl.textContent = "All clear · 0 active outages";
      listEl.innerHTML = `<div class="empty">No active JPS outages reported islandwide right now.</div>`;
    } else {
      pillEl.className = "pill warn";
      pillEl.textContent = `${outages.length} active · ${totalCust.toLocaleString("en-US")} affected`;
      listEl.innerHTML = "";
    }

    if (!this._leafletReady || !window.L || !this._layerGroup) return;
    const L = window.L;
    this._layerGroup.clearLayers();
    this._markers = {};

    // Home marker from HA zone.home (never hardcoded).
    const homeLat = this._hass?.states?.["zone.home"]?.attributes?.latitude;
    const homeLon = this._hass?.states?.["zone.home"]?.attributes?.longitude;
    if (Number.isFinite(Number(homeLat)) && Number.isFinite(Number(homeLon))) {
      const homeIcon = L.divIcon({
        className: "",
        html: `<div class="pin home" style="width:26px;height:26px;">H</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      L.marker([Number(homeLat), Number(homeLon)], { icon: homeIcon })
        .addTo(this._layerGroup)
        .bindPopup("<strong>Home</strong><br/>From Home Assistant zone.home");
    }

    outages.forEach((o, idx) => {
      const lat = Number(o.outage_location_y);
      const lon = Number(o.outage_location_x);
      const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);
      const customers = Number(o.total_customers_affected || 0);
      const cls = String(o.outage_type || "").toLowerCase() === "planned" ? "planned" : "unplanned";
      const addr = o.outage_address || "JPS Outage";
      const parish = o.outage_parish || "";
      const eta = o.estimated_restoration_date || "Investigating";
      const started = o.outage_start_date || "—";
      const id = String(o.outage_number || idx);

      if (hasCoords) {
        const size = Math.min(38, Math.max(25, 22 + Math.sqrt(customers) * 1.05));
        const icon = L.divIcon({
          className: "",
          html: `<div class="pin ${cls}" style="width:${size}px;height:${size}px;">${customers || "!"}</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });
        const m = L.marker([lat, lon], { icon })
          .addTo(this._layerGroup)
          .bindPopup(
            `<div style="font-family:-apple-system,sans-serif;font-size:12px;line-height:1.45;">
              <strong style="font-size:13px;">${this._esc(addr)}</strong><br/>
              <span>${this._esc(parish)} · <b>${this._esc(o.outage_type || "Outage")}</b></span><br/>
              <span>Customers affected: <b>${customers.toLocaleString("en-US")}</b></span><br/>
              <span>Started: ${this._esc(started)}</span><br/>
              <span>ETA: ${this._esc(eta)}</span><br/>
              <span style="color:#64748b;">Ref: ${this._esc(id)}</span>
            </div>`
          );
        this._markers[id] = m;
      }

      const el = document.createElement("div");
      el.className = "item";
      el.innerHTML = `
        <div class="it-top">
          <span class="it-name">${this._esc(addr)}</span>
          <span class="badge ${cls}">${this._esc(o.outage_type || "Outage")}</span>
        </div>
        <div class="it-meta">
          ${this._esc(parish)} · <strong>${customers.toLocaleString("en-US")}</strong> affected<br/>
          Started ${this._esc(started)}<br/>
          ETA: ${this._esc(eta)}
        </div>
      `;
      el.addEventListener("click", () => {
        listEl.querySelectorAll(".item").forEach((x) => x.classList.remove("active"));
        el.classList.add("active");
        if (hasCoords && this._markers[id]) {
          this._map.flyTo([lat, lon], 13, { duration: 0.6 });
          this._markers[id].openPopup();
        }
      });
      listEl.appendChild(el);
    });
  }
}

if (!customElements.get("myjps-outage-map")) {
  customElements.define("myjps-outage-map", MyJPSOutageMap);
}

