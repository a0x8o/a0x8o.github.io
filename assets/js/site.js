/* ==========================================================================
   a0x8o.github.io — Interactive Labs & Editorial Logic
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     1. Theme Toggle & Hero Coordinate Telemetry
     ------------------------------------------------------------------------ */
  const root = document.documentElement;
  const themeBtn = document.getElementById("theme-toggle");
  const coordPill = document.getElementById("coord-pill");

  function readStoredTheme() {
    try {
      return localStorage.getItem("a0x8o-theme");
    } catch (_) {
      return null;
    }
  }

  function setTheme(theme) {
    root.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("a0x8o-theme", theme);
    } catch (_) {}
    if (themeBtn) {
      themeBtn.textContent = theme === "dark" ? "Paper Mode" : "Dark Atlas";
    }
    if (window.__renderGeo) window.__renderGeo();
  }

  const savedTheme = readStoredTheme();
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  setTheme(savedTheme || (prefersDark ? "dark" : "light"));

  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      setTheme(next);
    });
  }

  const heroEl = document.querySelector(".hero");
  if (heroEl && coordPill) {
    heroEl.addEventListener("mousemove", (e) => {
      const r = heroEl.getBoundingClientRect();
      const lon = ((e.clientX - r.left) / r.width) * 360 - 180;
      const lat = 70 - ((e.clientY - r.top) / r.height) * 140;
      const ns = lat >= 0 ? "N" : "S";
      const ew = lon >= 0 ? "E" : "W";
      coordPill.textContent = `${Math.abs(lat).toFixed(2)}°${ns} · ${Math.abs(lon).toFixed(2)}°${ew}`;
    });
  }

  /* ------------------------------------------------------------------------
     2. Simplified World Continent Outlines (Cartographic Base Layer)
     ------------------------------------------------------------------------ */
  const WORLD_POLYGONS = [
    // North America
    [[-168,66],[-162,55],[-140,60],[-125,49],[-124,40],[-117,32],[-106,23],[-97,26],[-90,29],[-82,25],[-80,32],[-75,38],[-70,42],[-60,46],[-55,52],[-65,60],[-80,63],[-95,69],[-130,70],[-156,71],[-168,66]],
    // Central America
    [[-106,23],[-97,19],[-88,16],[-83,10],[-78,8],[-80,9],[-85,11],[-92,15],[-100,17],[-106,23]],
    // Greenland
    [[-52,60],[-42,60],[-20,70],[-18,81],[-45,83],[-62,76],[-54,68],[-52,60]],
    // South America
    [[-78,8],[-71,12],[-60,8],[-50,0],[-35,-6],[-38,-14],[-42,-23],[-52,-33],[-65,-42],[-68,-54],[-75,-48],[-72,-35],[-70,-18],[-81,-5],[-78,8]],
    // Europe
    [[-9,37],[-9,43],[-2,43],[-4,48],[2,51],[8,54],[10,58],[5,61],[15,69],[28,71],[42,67],[50,55],[40,47],[29,41],[24,37],[16,38],[12,44],[5,43],[-5,36],[-9,37]],
    // UK & Ireland
    [[-6,50],[2,51],[0,55],[-3,59],[-6,57],[-5,52],[-6,50]],
    // Africa
    [[-17,15],[-12,28],[-6,36],[10,37],[25,32],[33,31],[43,12],[51,12],[40,-5],[35,-24],[20,-35],[15,-26],[12,-6],[9,4],[-8,5],[-17,15]],
    // Madagascar
    [[44,-25],[47,-25],[50,-15],[49,-12],[44,-18],[44,-25]],
    // Asia
    [[29,41],[40,47],[50,55],[60,68],[105,74],[140,72],[170,66],[162,55],[142,53],[135,44],[129,35],[121,31],[120,23],[109,20],[108,12],[100,13],[103,1],[98,8],[92,22],[80,8],[72,20],[67,25],[56,26],[48,30],[36,36],[29,41]],
    // Arabian Peninsula
    [[35,30],[48,30],[59,22],[52,16],[43,13],[38,21],[35,30]],
    // Japan
    [[130,31],[136,34],[141,38],[145,44],[140,42],[135,36],[130,33],[130,31]],
    // Indonesia / Maritime SE Asia
    [[96,5],[105,-6],[115,-8],[120,-8],[115,-4],[106,-1],[96,5]],
    [[109,2],[118,5],[118,-3],[110,-3],[109,2]],
    // Australia
    [[114,-22],[129,-14],[142,-11],[153,-26],[150,-37],[138,-35],[128,-32],[115,-34],[113,-26],[114,-22]],
    // New Zealand
    [[167,-46],[172,-44],[178,-37],[174,-35],[172,-41],[167,-46]]
  ];

  /* ------------------------------------------------------------------------
     3. Interactive Lab 01: Geospatial H3 / Spatial-Index Explorer
     ------------------------------------------------------------------------ */
  const canvas = document.getElementById("geo-canvas");
  const ctx = canvas ? canvas.getContext("2d") : null;

  const geoState = {
    mode: "hexbin", // "hexbin" | "points" | "us-ports"
    res: 2,         // 1 (coarse) .. 4 (fine)
    sizeFilter: "ALL",
    query: "",
    zoom: 1,
    centerLon: 10,
    centerLat: 18,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragLon: 0,
    dragLat: 0,
    wpiPorts: [],
    usPorts: [],
    hexBins: [],
    hoveredItem: null,
    selectedItem: null
  };

  const HARBOR_LABELS = {
    L: "Large",
    M: "Medium",
    S: "Small",
    V: "Very Small",
    U: "Unclassified"
  };

  const SHELTER_LABELS = {
    E: "Excellent",
    G: "Good",
    F: "Fair",
    P: "Poor",
    N: "None"
  };

  const RES_DEG = { 1: 14, 2: 8.5, 3: 5.2, 4: 3.1 };
  const RES_H3_EQ = { 1: "H3 ~R1", 2: "H3 ~R2", 3: "H3 ~R3", 4: "H3 ~R4" };

  function getCssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function resizeCanvas() {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function project(lon, lat, w, h) {
    const scale = (w / 360) * geoState.zoom;
    const x = w / 2 + (lon - geoState.centerLon) * scale;
    const y = h / 2 - (lat - geoState.centerLat) * scale * 1.12;
    return [x, y];
  }

  function unproject(x, y, w, h) {
    const scale = (w / 360) * geoState.zoom;
    const lon = geoState.centerLon + (x - w / 2) / scale;
    const lat = geoState.centerLat - (y - h / 2) / (scale * 1.12);
    return [lon, lat];
  }

  function getFilteredWpi() {
    const q = geoState.query.trim().toLowerCase();
    return geoState.wpiPorts.filter((p) => {
      if (geoState.sizeFilter !== "ALL" && p[4] !== geoState.sizeFilter) return false;
      if (q && !p[2].toLowerCase().includes(q) && !p[3].toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function getFilteredUsPorts() {
    const q = geoState.query.trim().toLowerCase();
    if (!q || q === "us" || q === "usa" || q === "united states") return geoState.usPorts;
    return geoState.usPorts.filter((p) => (p.port_name || "").toLowerCase().includes(q));
  }

  // Pointy-top axial hex binning in degree space
  function computeHexBins(ports, degRadius) {
    const r = degRadius;
    const sqrt3 = Math.sqrt(3);
    const bins = new Map();

    for (let i = 0; i < ports.length; i++) {
      const p = ports[i];
      const lon = p[0];
      const lat = p[1];
      const qf = ((sqrt3 / 3) * lon - (1 / 3) * lat) / r;
      const rf = ((2 / 3) * lat) / r;
      // Cube rounding
      let x = qf, z = rf, y = -x - z;
      let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
      const xDiff = Math.abs(rx - x), yDiff = Math.abs(ry - y), zDiff = Math.abs(rz - z);
      if (xDiff > yDiff && xDiff > zDiff) rx = -ry - rz;
      else if (yDiff > zDiff) ry = -rx - rz;
      else rz = -rx - ry;

      const key = `${rx},${rz}`;
      let bin = bins.get(key);
      if (!bin) {
        const cLon = r * (sqrt3 * rx + (sqrt3 / 2) * rz);
        const cLat = r * (1.5 * rz);
        bin = { key, q: rx, r: rz, lon: cLon, lat: cLat, radius: r, ports: [], largeCount: 0 };
        bins.set(key, bin);
      }
      bin.ports.push(p);
      if (p[4] === "L") bin.largeCount++;
    }
    return Array.from(bins.values());
  }

  function hexColor(t) {
    // 0..1 interpolation: ocean-teal -> warm ochre -> vermilion
    if (t < 0.45) {
      const u = t / 0.45;
      return `rgba(29, 107, 123, ${(0.24 + u * 0.54).toFixed(2)})`;
    } else if (t < 0.78) {
      const u = (t - 0.45) / 0.33;
      const r = Math.round(29 + u * (217 - 29));
      const g = Math.round(107 + u * (130 - 107));
      const b = Math.round(123 + u * (43 - 123));
      return `rgba(${r}, ${g}, ${b}, 0.84)`;
    } else {
      const u = (t - 0.78) / 0.22;
      const r = Math.round(217 + u * (200 - 217));
      const g = Math.round(130 + u * (75 - 130));
      const b = Math.round(43 + u * (49 - 43));
      return `rgba(${r}, ${g}, ${b}, 0.92)`;
    }
  }

  function drawHex(lon, lat, degR, w, h, fill, stroke, lineWidth) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 180) * (60 * i - 30);
      const vx = lon + degR * Math.cos(angle);
      const vy = lat + degR * Math.sin(angle);
      const [px, py] = project(vx, vy, w, h);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 0.8;
      ctx.stroke();
    }
  }

  function updateGeoStats(filteredCount, bins) {
    const el1 = document.getElementById("stat-records");
    const el2 = document.getElementById("stat-cells");
    const el3 = document.getElementById("stat-peak");
    const el4 = document.getElementById("stat-ratio");
    if (!el1) return;

    if (geoState.mode === "us-ports") {
      const usFiltered = getFilteredUsPorts();
      const totalTons = usFiltered.reduce((s, p) => s + (p.total || 0), 0);
      const top = usFiltered[0];
      el1.textContent = `${usFiltered.length} ports`;
      el2.textContent = `${(totalTons / 1e6).toFixed(1)}M t`;
      el3.textContent = top ? `${(top.total / 1e6).toFixed(1)}M t` : "—";
      el4.textContent = "NTAD US";
      return;
    }

    el1.textContent = filteredCount.toLocaleString();
    if (geoState.mode === "hexbin") {
      const maxCount = bins.reduce((m, b) => Math.max(m, b.ports.length), 0);
      const ratio = bins.length ? (filteredCount / bins.length).toFixed(1) : "0";
      el2.textContent = `${bins.length} cells`;
      el3.textContent = `${maxCount} / cell`;
      el4.textContent = `${ratio}x (${RES_H3_EQ[geoState.res]})`;
    } else {
      const countries = new Set(getFilteredWpi().map((p) => p[3])).size;
      el2.textContent = `${countries} nations`;
      el3.textContent = geoState.sizeFilter === "ALL" ? "All sizes" : HARBOR_LABELS[geoState.sizeFilter];
      el4.textContent = "Point Cloud";
    }
  }

  function renderInspector(item) {
    const box = document.getElementById("geo-inspector");
    if (!box) return;

    if (!item) {
      if (geoState.mode === "us-ports") {
        const usFiltered = getFilteredUsPorts();
        box.innerHTML = `
          <h4>U.S. Strategic Seaports</h4>
          <div class="inspector-meta">${usFiltered.length ? "Hover or click any port circle to inspect annual import, export, and domestic tonnage." : "No U.S. strategic seaports match the current filter."}</div>
          <ul class="port-list">
            ${usFiltered.slice(0, 6).map((p) => `
              <li><span>${p.port_name}</span><strong>${(p.total / 1e6).toFixed(1)}M t</strong></li>
            `).join("")}
          </ul>`;
      } else {
        box.innerHTML = `
          <h4>Spatial Cell Inspector</h4>
          <div class="inspector-meta">Hover or click any ${geoState.mode === "hexbin" ? "hexagonal bin" : "port marker"} on the map to inspect underlying World Port Index records.</div>
          <p style="margin:0;color:var(--ink-muted);font-size:0.8rem;">
            Drag to pan, scroll or use <code>+ / -</code> to zoom. Adjust the resolution slider to see how hexagonal indexing (Mosaic / H3) compresses 3,669 global ports into spatial partitions.
          </p>`;
      }
      return;
    }

    if (item.kind === "hex") {
      const b = item.data;
      const countries = Array.from(new Set(b.ports.map((p) => p[3]).filter(Boolean))).slice(0, 6).join(", ");
      const sorted = [...b.ports].sort((a, c) => (a[4] === "L" ? -1 : c[4] === "L" ? 1 : 0));
      box.innerHTML = `
        <h4>Hex Cell [${b.q}, ${b.r}]</h4>
        <div class="inspector-meta">${b.ports.length} ports · ${b.largeCount} large · Center ${b.lat.toFixed(1)}°, ${b.lon.toFixed(1)}°</div>
        <div class="inspector-meta">Countries: ${countries || "—"}</div>
        <ul class="port-list">
          ${sorted.slice(0, 7).map((p) => `
            <li><span>${p[2]} (${p[3]})</span><strong>${HARBOR_LABELS[p[4]] || p[4]}</strong></li>
          `).join("")}
          ${sorted.length > 7 ? `<li style="color:var(--ink-soft);border:none;">+ ${sorted.length - 7} more ports in cell</li>` : ""}
        </ul>`;
    } else if (item.kind === "port") {
      const group = item.coincident && item.coincident.length > 1 ? item.coincident : [item.data];
      const p = group[0];
      if (group.length > 1) {
        const countries = [...new Set(group.map((pt) => pt[3]).filter(Boolean))].join(" / ");
        box.innerHTML = `
          <h4>${group.length} Ports at ${p[1].toFixed(3)}°, ${p[0].toFixed(3)}°</h4>
          <div class="inspector-meta">${countries} · Coincident coordinates</div>
          <ul class="port-list">
            ${group.map((pt) => `
              <li>
                <span><strong>${pt[2]}</strong> (${pt[3]}, ${HARBOR_LABELS[pt[4]] || pt[4]}, ${pt[5] || "—"})</span>
                <span>Shelter: ${SHELTER_LABELS[pt[6]] || pt[6] || "—"} · ${pt[7]} ft</span>
              </li>
            `).join("")}
          </ul>`;
      } else {
        box.innerHTML = `
          <h4>${p[2]}</h4>
          <div class="inspector-meta">${p[3]} · ${p[1].toFixed(3)}°, ${p[0].toFixed(3)}°</div>
          <ul class="port-list">
            <li><span>Harbor Size</span><strong>${HARBOR_LABELS[p[4]] || p[4]}</strong></li>
            <li><span>Harbor Type</span><strong>${p[5] || "—"}</strong></li>
            <li><span>Shelter</span><strong>${SHELTER_LABELS[p[6]] || p[6] || "—"}</strong></li>
            <li><span>Tide Range</span><strong>${p[7]} ft</strong></li>
          </ul>`;
      }
    } else if (item.kind === "us-port") {
      const p = item.data;
      const total = p.total || 1;
      const impPct = ((p.imports / total) * 100).toFixed(1);
      const expPct = ((p.exports / total) * 100).toFixed(1);
      const domPct = ((p.domestic / total) * 100).toFixed(1);
      box.innerHTML = `
        <h4>${p.port_name}</h4>
        <div class="inspector-meta">Total: ${(p.total / 1e6).toFixed(2)}M short tons · ${p.latitude.toFixed(2)}°, ${p.longitude.toFixed(2)}°</div>
        <div class="tonnage-bar" title="Imports / Exports / Domestic">
          <div class="tonnage-imp" style="width:${impPct}%"></div>
          <div class="tonnage-exp" style="width:${expPct}%"></div>
          <div class="tonnage-dom" style="width:${domPct}%"></div>
        </div>
        <ul class="port-list">
          <li><span style="color:var(--teal);">● Imports</span><strong>${(p.imports / 1e6).toFixed(1)}M t (${impPct}%)</strong></li>
          <li><span style="color:var(--accent);">● Exports</span><strong>${(p.exports / 1e6).toFixed(1)}M t (${expPct}%)</strong></li>
          <li><span style="color:var(--ochre);">● Domestic</span><strong>${(p.domestic / 1e6).toFixed(1)}M t (${domPct}%)</strong></li>
        </ul>`;
    }
  }

  function usPortRadius(p, maxT) {
    return 6 + Math.sqrt((p.total || 0) / maxT) * 20;
  }

  function renderGeo() {
    if (!canvas || !ctx) return;
    resizeCanvas();
    const w = canvas.getBoundingClientRect().width;
    const h = canvas.getBoundingClientRect().height;

    const ocean = getCssVar("--map-ocean");
    const land = getCssVar("--map-land");
    const landStroke = getCssVar("--map-land-stroke");
    const grid = getCssVar("--map-grid");
    const accent = getCssVar("--accent");
    const teal = getCssVar("--teal");
    const ochre = getCssVar("--ochre");

    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, w, h);

    // Graticule grid
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    for (let lon = -180; lon <= 180; lon += 30) {
      const [x1, y1] = project(lon, -80, w, h);
      const [x2, y2] = project(lon, 85, w, h);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    for (let lat = -60; lat <= 75; lat += 30) {
      const [x1, y1] = project(-180, lat, w, h);
      const [x2, y2] = project(180, lat, w, h);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Simplified Continents
    ctx.fillStyle = land;
    ctx.strokeStyle = landStroke;
    ctx.lineWidth = 1;
    for (const poly of WORLD_POLYGONS) {
      ctx.beginPath();
      poly.forEach(([lon, lat], idx) => {
        const [x, y] = project(lon, lat, w, h);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (geoState.mode === "hexbin") {
      const filtered = getFilteredWpi();
      const degR = RES_DEG[geoState.res] || 8.5;
      const bins = computeHexBins(filtered, degR);
      geoState.hexBins = bins;
      const maxCount = Math.max(1, bins.reduce((m, b) => Math.max(m, b.ports.length), 1));

      for (const b of bins) {
        const t = Math.log1p(b.ports.length) / Math.log1p(maxCount);
        const isSel = geoState.selectedItem?.kind === "hex" && geoState.selectedItem.data.key === b.key;
        const isHov = geoState.hoveredItem?.kind === "hex" && geoState.hoveredItem.data.key === b.key;
        drawHex(
          b.lon,
          b.lat,
          degR * 0.96,
          w,
          h,
          hexColor(t),
          isSel || isHov ? accent : "rgba(255,255,255,0.28)",
          isSel || isHov ? 2.2 : 0.7
        );
      }
      updateGeoStats(filtered.length, bins);
    } else if (geoState.mode === "points") {
      const filtered = getFilteredWpi();
      const sizeColors = { L: accent, M: ochre, S: teal, V: "rgba(29,107,123,0.45)", U: "#888" };
      const sizeRad = { L: 4.1, M: 3.0, S: 2.1, V: 1.5, U: 1.5 };
      for (const p of filtered) {
        const [x, y] = project(p[0], p[1], w, h);
        if (x < -10 || x > w + 10 || y < -10 || y > h + 10) continue;
        ctx.beginPath();
        ctx.arc(x, y, sizeRad[p[4]] || 1.8, 0, Math.PI * 2);
        ctx.fillStyle = sizeColors[p[4]] || teal;
        ctx.fill();
      }
      if (geoState.hoveredItem?.kind === "port" || geoState.selectedItem?.kind === "port") {
        const p = (geoState.hoveredItem || geoState.selectedItem).data;
        const [x, y] = project(p[0], p[1], w, h);
        ctx.beginPath();
        ctx.arc(x, y, 7.5, 0, Math.PI * 2);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      updateGeoStats(filtered.length, []);
    } else if (geoState.mode === "us-ports") {
      const usFiltered = getFilteredUsPorts();
      const maxT = Math.max(1, ...geoState.usPorts.map((p) => p.total || 0));
      for (const p of usFiltered) {
        const [x, y] = project(p.longitude, p.latitude, w, h);
        const rad = usPortRadius(p, maxT);
        const isSel = geoState.selectedItem?.kind === "us-port" && geoState.selectedItem.data.port_name === p.port_name;
        const isHov = geoState.hoveredItem?.kind === "us-port" && geoState.hoveredItem.data.port_name === p.port_name;
        const exportHeavy = (p.exports || 0) >= (p.imports || 0);
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fillStyle = exportHeavy ? "rgba(200, 75, 49, 0.55)" : "rgba(29, 107, 123, 0.55)";
        ctx.fill();
        ctx.strokeStyle = isSel || isHov ? "#ffffff" : (exportHeavy ? accent : teal);
        ctx.lineWidth = isSel || isHov ? 2.4 : 1.3;
        ctx.stroke();

        // Label major ports cleanly without overlap
        if (p.total > 45e6 || isSel || isHov) {
          ctx.font = '600 11px Consolas, monospace';
          ctx.fillStyle = getCssVar("--ink");
          const shortName = p.port_name.split(",")[0];
          const isBeaumont = shortName === "Beaumont";
          const lx = isBeaumont ? x + rad + 4 : x + rad + 5;
          const ly = isBeaumont ? y - rad - 3 : y + 4;
          ctx.fillText(shortName, lx, ly);
        }
      }
      updateGeoStats(usFiltered.length, []);
    }
  }

  window.__renderGeo = renderGeo;

  function hitTestGeo(clientX, clientY) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const w = rect.width;
    const h = rect.height;

    if (geoState.mode === "hexbin") {
      const [lon, lat] = unproject(mx, my, w, h);
      const degR = RES_DEG[geoState.res] || 8.5;
      let best = null;
      let bestDist = degR * 1.05;
      for (const b of geoState.hexBins) {
        const d = Math.hypot(b.lon - lon, b.lat - lat);
        if (d < bestDist) {
          bestDist = d;
          best = b;
        }
      }
      return best ? { kind: "hex", data: best } : null;
    }

    if (geoState.mode === "points") {
      const filtered = getFilteredWpi();
      let best = null;
      let bestPx = 12;
      for (const p of filtered) {
        const [x, y] = project(p[0], p[1], w, h);
        const d = Math.hypot(x - mx, y - my);
        if (d < bestPx) {
          bestPx = d;
          best = p;
        }
      }
      if (!best) return null;
      const coincident = filtered.filter(
        (p) => Math.abs(p[0] - best[0]) < 1e-4 && Math.abs(p[1] - best[1]) < 1e-4
      );
      return { kind: "port", data: best, coincident };
    }

    if (geoState.mode === "us-ports") {
      const usFiltered = getFilteredUsPorts();
      const maxT = Math.max(1, ...geoState.usPorts.map((p) => p.total || 0));
      let best = null;
      let bestDist = Infinity;
      for (const p of usFiltered) {
        const [x, y] = project(p.longitude, p.latitude, w, h);
        const rad = usPortRadius(p, maxT);
        const d = Math.hypot(x - mx, y - my);
        if (d <= rad && d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      return best ? { kind: "us-port", data: best } : null;
    }
    return null;
  }

  function initGeoLab() {
    if (!canvas) return;

    Promise.all([
      fetch("assets/data/wpi-compact.json").then((r) => r.json()),
      fetch("gis/NTAD_Commercial_Strategic_Seaports_2140018384719147799.geojson").then((r) => r.json())
    ])
      .then(([wpi, ntad]) => {
        geoState.wpiPorts = wpi.ports || [];
        geoState.usPorts = (ntad.features || [])
          .map((f) => f.properties)
          .sort((a, b) => (b.total || 0) - (a.total || 0));
        renderGeo();
        renderInspector(null);
      })
      .catch((err) => {
        console.error("Failed to load geospatial datasets:", err);
      });

    // Mode buttons
    document.querySelectorAll("[data-geo-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-geo-mode]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        geoState.mode = btn.dataset.geoMode;
        geoState.hoveredItem = null;
        geoState.selectedItem = null;
        const resWrap = document.getElementById("res-control");
        const sizeWrap = document.getElementById("size-control");
        if (geoState.mode === "us-ports") {
          geoState.zoom = 3.2;
          geoState.centerLon = -96;
          geoState.centerLat = 35;
          if (resWrap) resWrap.style.display = "none";
          if (sizeWrap) sizeWrap.style.display = "none";
        } else {
          geoState.zoom = 1;
          geoState.centerLon = 10;
          geoState.centerLat = 18;
          if (resWrap) resWrap.style.display = geoState.mode === "hexbin" ? "inline-flex" : "none";
          if (sizeWrap) sizeWrap.style.display = "inline-flex";
        }
        renderGeo();
        renderInspector(null);
      });
    });

    const resInput = document.getElementById("geo-res");
    const resLabel = document.getElementById("geo-res-label");
    if (resInput) {
      resInput.addEventListener("input", () => {
        geoState.res = Number(resInput.value);
        if (resLabel) resLabel.textContent = RES_H3_EQ[geoState.res];
        geoState.selectedItem = null;
        renderGeo();
        renderInspector(null);
      });
    }

    const sizeSel = document.getElementById("geo-size");
    if (sizeSel) {
      sizeSel.addEventListener("change", () => {
        geoState.sizeFilter = sizeSel.value;
        geoState.selectedItem = null;
        geoState.hoveredItem = null;
        renderGeo();
        renderInspector(null);
      });
    }

    const searchInput = document.getElementById("geo-search");
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        geoState.query = searchInput.value;
        geoState.selectedItem = null;
        geoState.hoveredItem = null;
        renderGeo();
        renderInspector(null);
      });
    }

    // Zoom & pan
    document.getElementById("geo-zoom-in")?.addEventListener("click", () => {
      geoState.zoom = Math.min(8, geoState.zoom * 1.35);
      renderGeo();
    });
    document.getElementById("geo-zoom-out")?.addEventListener("click", () => {
      geoState.zoom = Math.max(0.9, geoState.zoom / 1.35);
      renderGeo();
    });
    document.getElementById("geo-reset")?.addEventListener("click", () => {
      if (geoState.mode === "us-ports") {
        geoState.zoom = 3.2; geoState.centerLon = -96; geoState.centerLat = 35;
      } else {
        geoState.zoom = 1; geoState.centerLon = 10; geoState.centerLat = 18;
      }
      renderGeo();
    });

    let activePointerId = null;
    let movedDuringDrag = false;

    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      activePointerId = e.pointerId;
      movedDuringDrag = false;
      geoState.dragging = true;
      geoState.dragStartX = e.clientX;
      geoState.dragStartY = e.clientY;
      geoState.dragLon = geoState.centerLon;
      geoState.dragLat = geoState.centerLat;
      canvas.style.cursor = "grabbing";
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      }
    });

    function endDrag(e) {
      if (geoState.dragging && (activePointerId === null || e.pointerId === activePointerId)) {
        geoState.dragging = false;
        activePointerId = null;
        canvas.style.cursor = "crosshair";
      }
    }

    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);

    canvas.addEventListener("pointermove", (e) => {
      if (geoState.dragging && e.pointerId === activePointerId) {
        const dx = e.clientX - geoState.dragStartX;
        const dy = e.clientY - geoState.dragStartY;
        if (Math.hypot(dx, dy) > 4) movedDuringDrag = true;
        const w = canvas.getBoundingClientRect().width;
        const scale = (w / 360) * geoState.zoom;
        geoState.centerLon = geoState.dragLon - dx / scale;
        geoState.centerLat = Math.max(-70, Math.min(75, geoState.dragLat + dy / (scale * 1.12)));
        renderGeo();
        return;
      }
      if (e.pointerType !== "mouse") return;
      const hit = hitTestGeo(e.clientX, e.clientY);
      geoState.hoveredItem = hit;
      renderGeo();
      if (hit) renderInspector(hit);
      else if (geoState.selectedItem) renderInspector(geoState.selectedItem);
    });

    canvas.addEventListener("click", (e) => {
      if (movedDuringDrag) {
        movedDuringDrag = false;
        return;
      }
      const hit = hitTestGeo(e.clientX, e.clientY);
      geoState.selectedItem = hit;
      renderGeo();
      renderInspector(hit);
    });

    canvas.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        geoState.selectedItem = null;
        geoState.hoveredItem = null;
        renderGeo();
        renderInspector(null);
        return;
      }
      const step = (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") ? 1
        : (e.key === "ArrowLeft" || e.key === "ArrowUp") ? -1 : 0;
      if (!step) return;
      e.preventDefault();

      let items = [];
      let curIdx = -1;
      if (geoState.mode === "hexbin") {
        items = [...geoState.hexBins].sort((a, b) => b.ports.length - a.ports.length).map((b) => ({ kind: "hex", data: b }));
        curIdx = items.findIndex((it) => geoState.selectedItem?.kind === "hex" && geoState.selectedItem.data.key === it.data.key);
      } else if (geoState.mode === "points") {
        const filtered = getFilteredWpi();
        if (!filtered.length) return;
        curIdx = filtered.findIndex((p) => geoState.selectedItem?.kind === "port" && geoState.selectedItem.data === p);
        const nextIdx = curIdx === -1 ? (step > 0 ? 0 : filtered.length - 1) : (curIdx + step + filtered.length) % filtered.length;
        const p = filtered[nextIdx];
        geoState.selectedItem = {
          kind: "port",
          data: p,
          coincident: filtered.filter((q) => Math.abs(q[0] - p[0]) < 1e-4 && Math.abs(q[1] - p[1]) < 1e-4)
        };
        geoState.hoveredItem = null;
        renderGeo();
        renderInspector(geoState.selectedItem);
        return;
      } else if (geoState.mode === "us-ports") {
        items = getFilteredUsPorts().map((p) => ({ kind: "us-port", data: p }));
        curIdx = items.findIndex((it) => geoState.selectedItem?.kind === "us-port" && geoState.selectedItem.data.port_name === it.data.port_name);
      }
      if (!items.length) return;
      const nextIdx = curIdx === -1 ? (step > 0 ? 0 : items.length - 1) : (curIdx + step + items.length) % items.length;
      geoState.selectedItem = items[nextIdx];
      geoState.hoveredItem = null;
      renderGeo();
      renderInspector(geoState.selectedItem);
    });

    window.addEventListener("resize", () => renderGeo());
  }

  /* ------------------------------------------------------------------------
     4. Interactive Lab 02: Reference Architecture Explorer
     ------------------------------------------------------------------------ */
  const ARCHITECTURES = {
    geo: {
      title: "Geospatial Lakehouse (Medallion + H3)",
      originalImg: "images/georefarch.png",
      originalCaption: "Original reference diagram hosted at /images/georefarch.png",
      nodes: [
        {
          id: "ingest",
          label: "Spatial Sources",
          sub: "GeoJSON · Shapefile · OSM · GeoTIFF",
          badge: "Stage 01 · Ingest",
          desc: "Ingests heterogeneous vector and raster formats (GeoJSON, Shapefiles, OSM PBF, KML, Parquet, GeoTIFF) into cloud object storage with schema evolution.",
          storage: "Cloud Object Store / Auto Loader",
          stack: "GDAL, PROJ, libgeotiff, shapelib, netCDF-C",
          tradeoff: "Preserves raw geometries verbatim so CRS fixes or re-indexing never require re-fetching upstream feeds.",
          trace: 'Read World_Port_Index.geojson → 3,669 Point geometries (CRS: EPSG:4326, 5.5 MB raw).'
        },
        {
          id: "refined",
          label: "Refined Delta",
          sub: "Validate Geometry · CRS · WKB",
          badge: "Stage 02 · Silver",
          desc: "Validates polygons/points, normalizes coordinate reference systems, encodes canonical WKB/GeoParquet columns, and commits with ACID guarantees.",
          storage: "Delta Lake (ACID + Compaction + Z-Order)",
          stack: "Apache Spark, Project Mosaic, Apache Sedona",
          tradeoff: "Separating geometry validation from enrichment prevents malformed polygons from breaking downstream spatial joins.",
          trace: 'ST_IsValid(geom) = true → normalized to EPSG:4326 WKB → committed Delta version #42.'
        },
        {
          id: "enriched",
          label: "H3 Spatial Index",
          sub: "Tessellate · H3 Chips · Aggregates",
          badge: "Stage 03 · Gold",
          desc: "Assigns hierarchical H3 hexagonal cell IDs across resolutions, tessellating complex polygons into chip indices for equi-join speed at petabyte scale.",
          storage: "Delta Lake partitioned / liquid-clustered by H3",
          stack: "Uber H3, Databricks Mosaic, GeoMesa",
          tradeoff: "Converting expensive spatial-predicate joins into integer H3 equi-joins yields 10–100x speedups on Spark.",
          trace: 'h3_longlatash3(lon, lat, 5) → 852a1072fffffff → pre-aggregated harbor density & tide stats.'
        },
        {
          id: "serving",
          label: "Analytics & ML",
          sub: "Spatial SQL · GNN/ML · Kepler.gl",
          badge: "Stage 04 · Serving",
          desc: "Serves interactive geospatial exploration, clustering, spatial disaggregation, and ML feature tables to notebooks, BI, and web map clients.",
          storage: "SQL Warehouses · Feature Store · GeoJSON/Tiles",
          stack: "Kepler.gl, CARTO, PySpark ML, Elemental C++",
          tradeoff: "Multi-resolution H3 rollups keep client payloads sub-200 KB while preserving drill-down fidelity.",
          trace: 'Served 3,669 ports binned at H3 ~R2 → 260 hex cells rendered at 60 fps.'
        }
      ]
    },
    cyber: {
      title: "Cybersecurity Context Graph",
      originalImg: "cyber/context-graph/Context_Graph_Architecture.png",
      originalCaption: "Original reference diagram hosted at /cyber/context-graph/Context_Graph_Architecture.png",
      nodes: [
        {
          id: "collectors",
          label: "Telemetry Feeds",
          sub: "AAD · Okta · CrowdStrike · Corelight",
          badge: "Stage 01 · Collectors",
          desc: "Continuously ingests identity, endpoint, and network telemetry via collector jobs into Bronze Delta tables without dropping nested security fields.",
          storage: "Bronze Delta (append-only raw JSON)",
          stack: "Databricks Collector Jobs, Auto Loader, Kafka",
          tradeoff: "Append-only raw retention supports retroactive threat hunting and incident forensics.",
          trace: 'Ingested Okta auth event + CrowdStrike process_rollup + Corelight conn.log (14,200 events/s).'
        },
        {
          id: "dlt",
          label: "DLT Edge Extraction",
          sub: "Entity Resolution · Graph Edges",
          badge: "Stage 02 · Transform",
          desc: "Delta Live Tables pipelines parse disparate schemas into canonical (src_entity, dst_entity, edge_type, ts) tuples linking users, hosts, IPs, and processes.",
          storage: "Declarative DLT Streaming Pipelines",
          stack: "Delta Live Tables, Spark Structured Streaming",
          tradeoff: "Declarative expectations catch malformed IOCs early while keeping incremental state bounded.",
          trace: 'Extracted edge: (user:j.doe) --[AUTH_TO]--> (host:fin-db-04) --[CONN]--> (ip:198.51.100.7).'
        },
        {
          id: "gold",
          label: "Multi-Window Graph",
          sub: "Silver Edges · Gold 1m / 1h / 1d",
          badge: "Stage 03 · Gold Tables",
          desc: "Materializes fine-grained Silver edges alongside pre-aggregated Gold time windows (1m, 1h, 1d) for rapid multi-hop BFS and blast-radius queries.",
          storage: "Silver & Gold Delta Tables",
          stack: "GraphFrames, Apache Spark, Delta Lake",
          tradeoff: "Time-windowed edge rollups avoid scanning billions of raw events during active SOC triage.",
          trace: 'Rolled up 1h edge weight = 47 connections; connected-component impact score = 0.89.'
        },
        {
          id: "views",
          label: "Unified Edges & UI",
          sub: "Notebooks · Dashboards · SOC Apps",
          badge: "Stage 04 · Investigation",
          desc: "Exposes a Unified Edges View powering incident investigation notebooks, executive dashboards, and interactive graph exploration UIs.",
          storage: "Unity Catalog Views & SQL Endpoints",
          stack: "Databricks SQL, Graphistry, Custom SOC UIs",
          tradeoff: "Single governed view enforces row-level access across identity and network domains.",
          trace: 'Returned 3-hop BFS path from compromised token to staging bucket in 420 ms.'
        }
      ]
    },
    ocsf: {
      title: "OCSF Streaming Security Pipeline",
      originalImg: "cyber/ocsf/ocsf_ref_arch.png",
      originalCaption: "Original reference diagram hosted at /cyber/ocsf/ocsf_ref_arch.png",
      nodes: [
        {
          id: "zeek",
          label: "Zeek / Bro Logs",
          sub: "HTTP · DNS · FTP · Netflow",
          badge: "Stage 01 · Sources",
          desc: "Streams protocol-specific network sensors (Zeek/Bro HTTP, DNS, FTP) into dedicated raw Bronze tables for decoupled schema management.",
          storage: "Bronze Delta (http_raw, dns_raw, ftp_raw)",
          stack: "Zeek, Kafka, Spark Structured Streaming",
          tradeoff: "Splitting raw tables by protocol isolates high-volume DNS bursts from lower-volume auth logs.",
          trace: 'Streamed Zeek dns.log batch (8,400 queries) + http.log batch (2,100 requests).'
        },
        {
          id: "normalize",
          label: "OCSF Mapping",
          sub: "DLT / Structured Streaming",
          badge: "Stage 02 · Normalize",
          desc: "Maps vendor- and sensor-specific fields into Open Cybersecurity Schema Framework (OCSF) activity classes with strict typing and enrichment.",
          storage: "Silver OCSF Tables & Views",
          stack: "OCSF Schema, Delta Live Tables, PySpark",
          tradeoff: "Materializing hot classes (http_activity, dns_activity) while keeping cold classes as views cuts storage cost.",
          trace: 'Mapped Zeek id.orig_h → src_endpoint.ip, query → dns_activity.query.hostname (OCSF v1.1).'
        },
        {
          id: "detect",
          label: "Streaming IOC Match",
          sub: "Threat Intel Joins · Anomaly Rules",
          badge: "Stage 03 · Detection",
          desc: "Joins normalized OCSF streams against threat intelligence feeds and behavioral rules with watermarked streaming state.",
          storage: "State Store + Threat Intel Delta Table",
          stack: "Structured Streaming, RocksDB State Store",
          tradeoff: "Standardized OCSF columns let one detection rule run identically across Zeek, Corelight, and cloud VPC logs.",
          trace: 'Matched dns_activity.query against active C2 IOC list → severity: HIGH.'
        },
        {
          id: "alerts",
          label: "Alerts & Response",
          sub: "Gold Alerts · SIEM / SOAR",
          badge: "Stage 04 · Action",
          desc: "Writes deduplicated, context-enriched alerts to Gold Delta tables and triggers downstream SOAR playbooks or SOC dashboards.",
          storage: "Gold Alerts Delta Table",
          stack: "Databricks Workflows, Webhook / SOAR",
          tradeoff: "Keeping alerts in Delta creates a closed feedback loop for tuning false-positive rates with ML.",
          trace: 'Emitted alert #SEC-90412 (DNS tunneling suspect) → latency end-to-end: 1.8s.'
        }
      ]
    },
    genai: {
      title: "GenAI & High-Throughput LLM Stack",
      originalImg: null,
      originalCaption: null,
      nodes: [
        {
          id: "knowledge",
          label: "Data & Agent Skills",
          sub: "Lakehouse · Vector/Graph · Skills",
          badge: "Stage 01 · Context",
          desc: "Connects governed enterprise tables, semantic metric views, and modular agent skills (MCP / NL2SQL) to ground LLM reasoning in live data.",
          storage: "Delta Lake · Unity Catalog · Vector Index",
          stack: "Databricks Metric Views, GraphRAG, Agent Skills",
          tradeoff: "Combining semantic SQL views with retrieval prevents hallucinated metrics in Public Sector & Financial Services domains.",
          trace: 'Resolved NL2SQL query against metric view → grounded context window (2,140 tokens).'
        },
        {
          id: "lifecycle",
          label: "Training & MLflow",
          sub: "Fine-Tuning · Eval · Registry",
          badge: "Stage 02 · Lifecycle",
          desc: "Tracks prompts, fine-tuning runs, quantization artifacts, and automated LLM-as-a-judge evaluations under versioned model governance.",
          storage: "MLflow Model Registry / OCI Artifacts",
          stack: "MLflow, PyTorch, Candle (Rust), KitOps",
          tradeoff: "Evaluating latency, cost, and faithfulness together prevents silent regressions on model swaps.",
          trace: 'Registered model v3.4 (FP8 quantized) → eval faithfulness 0.94, p95 TTFT 140 ms.'
        },
        {
          id: "inference",
          label: "Inference Engine",
          sub: "vLLM · KV Cache · MoE Kernels",
          badge: "Stage 03 · Serving",
          desc: "Optimizes time-to-first-token and throughput via continuous batching, prefix KV caching, custom Triton/MoE kernels, and Rust/C++ runtimes.",
          storage: "Distributed KV Cache Layer",
          stack: "vLLM, LMCache, Mistral.rs, BitNet, Fast MoE",
          tradeoff: "Prefix KV caching cuts repeated system-prompt compute by >60% in multi-turn agent loops.",
          trace: 'KV cache hit (78% prefix reused) → 118 tok/s streaming decode on GPU cluster.'
        },
        {
          id: "apps",
          label: "Enterprise Apps",
          sub: "NL2SQL Chat · Copilots · Workflows",
          badge: "Stage 04 · Product",
          desc: "Delivers audited, role-aware AI interfaces with citation trails, tool-use guardrails, and streaming telemetry back to the Lakehouse.",
          storage: "Audit Log & Feedback Tables",
          stack: "Genie-Juan, FastAPI, React, OIDC",
          tradeoff: "Logging every tool call and user correction feeds continuous offline fine-tuning.",
          trace: 'Delivered cited answer + SQL lineage to analyst; logged feedback trace #GEN-4410.'
        }
      ]
    }
  };

  let activeArchKey = "geo";
  let activeNodeIdx = 0;
  let showOriginalImg = false;
  let traceTimer = null;

  function renderArchDiagram() {
    const arch = ARCHITECTURES[activeArchKey];
    const svgFrame = document.getElementById("arch-svg-frame");
    const origFrame = document.getElementById("arch-original-frame");
    const origBtn = document.getElementById("arch-toggle-orig");
    if (!svgFrame) return;

    if (origBtn) {
      if (arch.originalImg) {
        origBtn.style.display = "inline-flex";
        origBtn.textContent = showOriginalImg ? "Interactive View" : "Original Diagram";
      } else {
        origBtn.style.display = "none";
        showOriginalImg = false;
      }
    }

    if (showOriginalImg && arch.originalImg) {
      svgFrame.style.display = "none";
      origFrame.style.display = "block";
      origFrame.innerHTML = `
        <img src="${arch.originalImg}" alt="${arch.title} original reference diagram" />
        <div class="arch-original-caption">${arch.originalCaption}</div>`;
    } else {
      svgFrame.style.display = "flex";
      origFrame.style.display = "none";

      const nodes = arch.nodes;
      const boxW = 148;
      const boxH = 92;
      const gap = 36;
      const startX = 18;
      const y = 78;
      const totalW = startX * 2 + nodes.length * boxW + (nodes.length - 1) * gap;

      const edgesSvg = nodes.slice(0, -1).map((_, i) => {
        const x1 = startX + (i + 1) * boxW + i * gap;
        const x2 = x1 + gap - 4;
        const cy = y + boxH / 2;
        return `
          <line x1="${x1}" y1="${cy}" x2="${x2}" y2="${cy}" stroke="var(--rule-strong)" stroke-width="2" />
          <polygon points="${x2},${cy - 5} ${x2 + 6},${cy} ${x2},${cy + 5}" fill="var(--accent)" />
        `;
      }).join("");

      const nodesSvg = nodes.map((n, i) => {
        const x = startX + i * (boxW + gap);
        const sel = i === activeNodeIdx ? "selected" : "";
        const parts = n.sub.split(" · ");
        const line1 = parts.slice(0, 2).join(" · ");
        const line2 = parts.slice(2).join(" · ");
        return `
          <g class="arch-node ${sel}" data-node-idx="${i}" tabindex="0" role="button" aria-label="${n.label}">
            <rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="10"
                  fill="var(--bg)" stroke="var(--rule-strong)" stroke-width="1.3" />
            <text x="${x + 12}" y="${y + 24}" font-family="Consolas, monospace" font-size="9.5" fill="var(--accent)">0${i + 1}</text>
            <text x="${x + 12}" y="${y + 46}" font-family="Hanken Grotesk, sans-serif" font-weight="700" font-size="12.5" fill="var(--ink)">${n.label}</text>
            <text x="${x + 12}" y="${y + 66}" font-family="Consolas, monospace" font-size="8.4" fill="var(--ink-soft)">${line1}</text>
            <text x="${x + 12}" y="${y + 79}" font-family="Consolas, monospace" font-size="8.4" fill="var(--ink-soft)">${line2}</text>
          </g>
        `;
      }).join("");

      svgFrame.innerHTML = `
        <svg viewBox="0 0 ${totalW} 248" role="img" aria-label="${arch.title} interactive pipeline">
          <text x="${startX}" y="30" font-family="Consolas, monospace" font-size="11" fill="var(--ink-soft)" letter-spacing="1.2">${arch.title.toUpperCase()}</text>
          <text x="${startX}" y="48" font-family="Instrument Sans, sans-serif" font-size="11" fill="var(--ink-muted)">Click any stage to inspect storage, stack, and design tradeoffs</text>
          ${edgesSvg}
          ${nodesSvg}
          <text x="${startX}" y="220" font-family="Consolas, monospace" font-size="10" fill="var(--ink-soft)">DATA FLOW  ────────────────────────────────────────────────────────────────────────▶</text>
        </svg>`;

      svgFrame.querySelectorAll(".arch-node").forEach((el) => {
        const pick = () => {
          activeNodeIdx = Number(el.dataset.nodeIdx);
          renderArchDiagram();
          renderArchDetail();
        };
        el.addEventListener("click", pick);
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
        });
      });
    }
  }

  function renderArchDetail() {
    const arch = ARCHITECTURES[activeArchKey];
    const node = arch.nodes[activeNodeIdx];
    const el = document.getElementById("arch-detail");
    if (!el || !node) return;

    el.innerHTML = `
      <span class="arch-stage-badge">${node.badge}</span>
      <h3>${node.label}</h3>
      <p>${node.desc}</p>
      <dl class="arch-specs">
        <div class="arch-spec-row"><dt>Storage</dt><dd>${node.storage}</dd></div>
        <div class="arch-spec-row"><dt>Stack</dt><dd>${node.stack}</dd></div>
        <div class="arch-spec-row"><dt>Tradeoff</dt><dd>${node.tradeoff}</dd></div>
      </dl>`;
  }

  function runArchTrace() {
    if (traceTimer) clearInterval(traceTimer);
    showOriginalImg = false;
    const arch = ARCHITECTURES[activeArchKey];
    const logEl = document.getElementById("arch-trace-log");
    let step = 0;

    function tick() {
      activeNodeIdx = step;
      renderArchDiagram();
      renderArchDetail();
      const nodeEl = document.querySelector(`.arch-node[data-node-idx="${step}"]`);
      if (nodeEl) nodeEl.classList.add("tracing");
      if (logEl) {
        logEl.innerHTML = `<strong>[TRACE 0${step + 1}/0${arch.nodes.length} · ${arch.nodes[step].label}]</strong> ${arch.nodes[step].trace}`;
      }
      step++;
      if (step >= arch.nodes.length) {
        clearInterval(traceTimer);
        traceTimer = null;
      }
    }
    tick();
    traceTimer = setInterval(tick, 1350);
  }

  function initArchLab() {
    document.querySelectorAll("[data-arch-key]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (traceTimer) { clearInterval(traceTimer); traceTimer = null; }
        document.querySelectorAll("[data-arch-key]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        activeArchKey = btn.dataset.archKey;
        activeNodeIdx = 0;
        showOriginalImg = false;
        renderArchDiagram();
        renderArchDetail();
        const logEl = document.getElementById("arch-trace-log");
        if (logEl) logEl.innerHTML = `Ready — click <strong>Simulate Record Trace</strong> to step a live payload through <code>${ARCHITECTURES[activeArchKey].title}</code>.`;
      });
    });

    document.getElementById("arch-toggle-orig")?.addEventListener("click", () => {
      showOriginalImg = !showOriginalImg;
      renderArchDiagram();
    });

    document.getElementById("arch-trace-btn")?.addEventListener("click", runArchTrace);

    renderArchDiagram();
    renderArchDetail();
  }

  /* ------------------------------------------------------------------------
     5. Curated Projects & OSS Ecosystem Filter
     ------------------------------------------------------------------------ */
  const PROJECTS = [
    {
      name: "covid-19-migration-study",
      kind: "authored",
      cat: ["authored", "geospatial", "lakehouse"],
      lang: "Python · PySpark",
      desc: "End-to-end analysis of U.S. domestic migration shifts (2020–2022) joining Census flows, CDC SVI, broadband, and remote-work indices with Project Mosaic."
    },
    {
      name: "data-ai-tutorials",
      kind: "authored",
      cat: ["authored", "genai"],
      lang: "Jupyter · Python",
      desc: "Curated hands-on tutorials and notebooks covering Python, Computer Vision, NLP, LLMs, PyTorch/TensorFlow, and MLOps workflows."
    },
    {
      name: "example-ci-cd-databricks",
      kind: "authored",
      cat: ["authored", "lakehouse"],
      lang: "Python",
      desc: "Reference CI/CD engineering template for Databricks projects using pytest, chispa for Spark DataFrame assertions, black, and Makefile automation."
    },
    {
      name: "flink-deployer",
      kind: "authored",
      cat: ["authored", "lakehouse"],
      lang: "Go",
      desc: "CLI utility to automate safe, repeatable job deployments and upgrades against Apache Flink clusters."
    },
    {
      name: "gitolly",
      kind: "authored",
      cat: ["authored"],
      lang: "Python",
      desc: "Lightweight CLI utility to clone and synchronize all GitHub repositories under an account in one command."
    },
    {
      name: "elemental",
      kind: "oss",
      cat: ["geospatial"],
      lang: "C++",
      desc: "Pinned · Distributed-memory, arbitrary-precision dense & sparse-direct linear algebra, conic optimization, and lattice reduction."
    },
    {
      name: "mosaic",
      kind: "oss",
      cat: ["geospatial", "lakehouse"],
      lang: "Scala · Python",
      desc: "Pinned · Databricks Labs geospatial extension for Apache Spark enabling fast H3 indexing and polygon tessellation at lakehouse scale."
    },
    {
      name: "geomesa",
      kind: "oss",
      cat: ["geospatial"],
      lang: "Scala",
      desc: "Pinned · Distributed spatio-temporal indexing and analytics suite for massive vector datasets across Spark and cloud stores."
    },
    {
      name: "netcdf-c",
      kind: "oss",
      cat: ["geospatial"],
      lang: "C",
      desc: "Pinned · Core C libraries and utilities for multidimensional scientific array & climate/geospatial raster datasets."
    },
    {
      name: "spark",
      kind: "oss",
      cat: ["lakehouse"],
      lang: "Scala · Python",
      desc: "Pinned · Apache Spark unified distributed analytics engine underpinning large-scale ETL, streaming, graph, and ML workloads."
    },
    {
      name: "vllm",
      kind: "oss",
      cat: ["genai"],
      lang: "Python · CUDA",
      desc: "Active Ecosystem · High-throughput, memory-efficient LLM inference engine with PagedAttention and continuous batching."
    },
    {
      name: "candle",
      kind: "oss",
      cat: ["genai"],
      lang: "Rust",
      desc: "Active Ecosystem · Minimalist ML & transformer inference framework written in Rust for lean, portable deployments."
    }
  ];

  function renderProjects(filter) {
    const grid = document.getElementById("projects-grid");
    if (!grid) return;
    const list = filter === "all" ? PROJECTS : PROJECTS.filter((p) => p.cat.includes(filter));
    grid.innerHTML = list.map((p) => `
      <a class="project-card" href="https://github.com/a0x8o/${p.name}" target="_blank" rel="noopener noreferrer">
        <div class="project-top">
          <span class="project-badge ${p.kind === "authored" ? "badge-authored" : "badge-oss"}">
            ${p.kind === "authored" ? "Authored" : "Pinned / OSS"}
          </span>
          <span class="project-lang">${p.lang}</span>
        </div>
        <h3>a0x8o/${p.name}</h3>
        <p>${p.desc}</p>
      </a>
    `).join("");
  }

  function initProjects() {
    renderProjects("all");
    document.querySelectorAll("[data-proj-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-proj-filter]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        renderProjects(btn.dataset.projFilter);
      });
    });
  }

  /* ------------------------------------------------------------------------
     6. Field Notes Reader Modal
     ------------------------------------------------------------------------ */
  const NOTES = [
    {
      id: "h3-lakehouse",
      date: "2025 · Spatial Systems",
      title: "Why Hexagonal Spatial Indexing Changes Lakehouse Joins",
      excerpt: "Turning expensive polygon-predicate shuffles into integer equi-joins with H3, Delta Lake, and Project Mosaic.",
      body: `
        <p>Traditional spatial joins over millions of points and complex administrative polygons bottleneck on broadcast limits and skewed bounding-box intersections. In a Lakehouse architecture, the highest-leverage move is pushing spatial indexing into the Silver-to-Gold boundary.</p>
        <p>By tessellating polygons into hierarchical H3 cell chips (preserving core vs. boundary flags) and indexing incoming point coordinates at matching resolution, a costly <code>ST_Contains</code> shuffle becomes a standard integer equi-join that Spark's Catalyst optimizer and Photon execute at native columnar speed.</p>
        <pre>-- Gold-layer H3 spatial aggregation pattern
SELECT
  h3_longlatash3(longitude, latitude, 5) AS h3_r5,
  COUNT(*) AS port_count,
  SUM(CASE WHEN harborsize = 'L' THEN 1 ELSE 0 END) AS large_harbors
FROM silver.world_port_index
GROUP BY 1;</pre>
        <p>Explore this pattern interactively in Lab 01 above using the live 3,669-port World Port Index dataset hosted in this repository.</p>`
    },
    {
      id: "covid-migration",
      date: "2025 · Applied DSML",
      title: "Modeling U.S. Pandemic Migration Shifts Across County-Level Features",
      excerpt: "Combining U.S. Census migration flows, CDC Social Vulnerability Index, broadband penetration, and remote-work elasticity in PySpark.",
      body: `
        <p>In <code>a0x8o/covid-19-migration-study</code>, we examine how domestic U.S. population shifts between 2020 and 2022 diverged from pre-pandemic baselines across more than 3,100 counties.</p>
        <p>Rather than treating migration as a flat tabular regression, joining county geometries with broadband coverage, remote-work capability, and CDC SVI reveals sharp spatial autocorrelation: high-density metro cores experienced net outflows toward mid-sized suburban and amenity counties with strong digital infrastructure.</p>
        <p>Using PySpark + Project Mosaic keeps feature engineering reproducible from raw Census CSVs and shapefiles through model evaluation notebooks.</p>`
    },
    {
      id: "cyber-context-graph",
      date: "2024 · Security Lakehouse",
      title: "Multi-Resolution Context Graphs on Delta Live Tables",
      excerpt: "Unifying Okta, Azure AD, CrowdStrike, and Zeek telemetry into time-windowed Silver/Gold edge tables for sub-second SOC triage.",
      body: `
        <p>Security investigations are fundamentally graph traversal problems: an analyst starts from a suspicious alert and needs every identity, host, process, and external IP within 2–3 hops. Querying raw JSON logs across four vendors during an active incident is too slow.</p>
        <p>The Context Graph architecture (see Lab 02) normalizes collector feeds into a canonical edge schema via Delta Live Tables, then pre-aggregates <code>1m</code>, <code>1h</code>, and <code>1d</code> Gold edge tables behind a single Unified Edges View. Investigators get interactive BFS paths without duplicating data out of the Lakehouse.</p>`
    }
  ];

  function initNotes() {
    const listEl = document.getElementById("notes-list");
    const modal = document.getElementById("note-modal");
    const modalDate = document.getElementById("modal-date");
    const modalTitle = document.getElementById("modal-title");
    const modalBody = document.getElementById("modal-body");
    const modalClose = document.getElementById("modal-close");
    if (!listEl || !modal) return;

    listEl.innerHTML = NOTES.map((n, idx) => `
      <button class="note-row" type="button" data-note-idx="${idx}">
        <span class="note-date">${n.date}</span>
        <div>
          <h3 class="note-title">${n.title}</h3>
          <p class="note-excerpt">${n.excerpt}</p>
        </div>
        <span class="note-arrow">Read →</span>
      </button>
    `).join("");

    let lastFocusedEl = null;

    function getModalFocusables() {
      return [...modal.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter((el) => !el.disabled && el.offsetParent !== null);
    }

    function openNote(idx, triggerEl) {
      const n = NOTES[idx];
      if (!n) return;
      lastFocusedEl = triggerEl || document.activeElement;
      modalDate.textContent = n.date;
      modalTitle.textContent = n.title;
      modalBody.innerHTML = n.body;
      modalBody.querySelectorAll("pre").forEach((pre) => pre.setAttribute("tabindex", "0"));
      modal.classList.add("open");
      modal.setAttribute("aria-hidden", "false");
      if (modalClose) modalClose.focus();
    }

    function closeNote() {
      modal.classList.remove("open");
      modal.setAttribute("aria-hidden", "true");
      if (lastFocusedEl && typeof lastFocusedEl.focus === "function" && lastFocusedEl.isConnected) {
        lastFocusedEl.focus();
      }
      lastFocusedEl = null;
    }

    listEl.querySelectorAll("[data-note-idx]").forEach((btn) => {
      btn.addEventListener("click", () => openNote(Number(btn.dataset.noteIdx), btn));
    });
    modalClose?.addEventListener("click", closeNote);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeNote();
    });
    window.addEventListener("keydown", (e) => {
      if (!modal.classList.contains("open")) return;
      if (e.key === "Escape") {
        closeNote();
        return;
      }
      if (e.key === "Tab") {
        const focusables = getModalFocusables();
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !modal.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !modal.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  document.addEventListener("DOMContentLoaded", () => {
    initGeoLab();
    initArchLab();
    initProjects();
    initNotes();
  });
})();
