/* =========================================================================
   charts.js - simple charts drawn with SVG and HTML (no chart library)
   Every function returns an HTML string that is placed in a container.
   ========================================================================= */
"use strict";

const Charts = {

  /* Donut chart
     data = [{ label, value, color }], center = { value, label } */
  donut(data, center = {}) {
    const total = data.reduce((s, d) => s + d.value, 0);
    const r = 70, c = 2 * Math.PI * r;       // radius and circumference
    let offset = 0;
    const rings = data.map(d => {
      const len = total ? (d.value / total) * c : 0;
      // stroke-dasharray draws only one slice of the circle
      const seg = `<circle cx="100" cy="100" r="${r}" fill="none" stroke="${d.color}" stroke-width="26"
        stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 100 100)">
        <title>${esc(d.label)}: ${d.value}</title></circle>`;
      offset += len;
      return seg;
    }).join("");

    const legend = data.map(d => `
      <li><span class="dot" style="background:${d.color}"></span>${esc(d.label)}
      <b>${d.value}</b><span class="muted">${pct(d.value, total)}%</span></li>`).join("");

    return `<div class="donut-wrap">
      <svg viewBox="0 0 200 200" class="donut" role="img" aria-label="Donut chart">
        <circle cx="100" cy="100" r="${r}" fill="none" stroke="var(--track)" stroke-width="26"/>
        ${rings}
        <text x="100" y="98" text-anchor="middle" class="donut-value">${esc(center.value ?? total)}</text>
        <text x="100" y="120" text-anchor="middle" class="donut-label">${esc(center.label ?? "Total")}</text>
      </svg>
      <ul class="legend">${legend}</ul>
    </div>`;
  },

  /* Area / line chart
     points = [{ label, value }] */
  area(points, { color = "#059669", height = 220 } = {}) {
    const W = 600, H = height, padL = 34, padR = 14, padT = 16, padB = 30;
    const max = Math.max(4, ...points.map(p => p.value));
    const niceMax = Math.ceil(max / 4) * 4;
    const x = i => padL + (i * (W - padL - padR)) / Math.max(1, points.length - 1);
    const y = v => padT + (H - padT - padB) * (1 - v / niceMax);

    const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
    const fill = `${line} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;

    let grid = "";
    for (let g = 0; g <= 4; g++) {
      const v = (niceMax / 4) * g;
      grid += `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" class="grid-line"/>
               <text x="${padL - 8}" y="${y(v) + 4}" text-anchor="end" class="axis-text">${v}</text>`;
    }
    const dots = points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.value)}" r="4" fill="var(--card)" stroke="${color}" stroke-width="2.5"><title>${esc(p.label)}: ${p.value}</title></circle>`).join("");
    const labels = points.map((p, i) => `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="axis-text">${esc(p.label)}</text>`).join("");

    return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Line chart">
      <defs><linearGradient id="areaGrad" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0%" stop-color="${color}" stop-opacity=".28"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/>
      </linearGradient></defs>
      ${grid}
      <path d="${fill}" fill="url(#areaGrad)"/>
      <path d="${line}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" class="draw-line"/>
      ${dots}${labels}
    </svg>`;
  },

  /* Grouped vertical bars (two series)
     groups = [{ label, a, b }], names = ["Leads", "Converted"] */
  groupedBars(groups, names = ["A", "B"], colors = ["#A7F3D0", "#059669"]) {
    const W = 600, H = 230, padL = 34, padB = 30, padT = 14;
    const max = Math.max(4, ...groups.flatMap(g => [g.a, g.b]));
    const niceMax = Math.ceil(max / 4) * 4;
    const slot = (W - padL - 10) / groups.length;
    const bw = Math.min(26, slot / 3);
    const y = v => padT + (H - padT - padB) * (1 - v / niceMax);

    let grid = "";
    for (let g = 0; g <= 4; g++) {
      const v = (niceMax / 4) * g;
      grid += `<line x1="${padL}" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}" class="grid-line"/>
               <text x="${padL - 8}" y="${y(v) + 4}" text-anchor="end" class="axis-text">${v}</text>`;
    }
    const bars = groups.map((g, i) => {
      const cx = padL + slot * i + slot / 2;
      const bar = (v, dx, col, name) => `<rect x="${cx + dx}" y="${y(v)}" width="${bw}" height="${y(0) - y(v)}" rx="4" fill="${col}" class="grow-bar"><title>${esc(g.label)} - ${name}: ${v}</title></rect>`;
      return bar(g.a, -bw - 2, colors[0], names[0]) + bar(g.b, 2, colors[1], names[1]) +
        `<text x="${cx}" y="${H - 8}" text-anchor="middle" class="axis-text">${esc(g.label)}</text>`;
    }).join("");

    return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Bar chart">${grid}${bars}</svg>
      <div class="legend-inline">
        <span><i class="dot" style="background:${colors[0]}"></i>${esc(names[0])}</span>
        <span><i class="dot" style="background:${colors[1]}"></i>${esc(names[1])}</span>
      </div>`;
  },

  /* Horizontal bars (HTML)
     rows = [{ label, value, color, text }] - text is shown at the end of the bar */
  hBars(rows, { max } = {}) {
    const top = max ?? Math.max(1, ...rows.map(r => r.value));
    return `<div class="hbars">${rows.map(r => `
      <div class="hbar-row">
        <span class="hbar-label">${esc(r.label)}</span>
        <div class="hbar-track"><div class="hbar-fill" style="width:${(r.value / top) * 100}%;background:${r.color || "var(--primary)"}"></div></div>
        <span class="hbar-value">${esc(r.text ?? r.value)}</span>
      </div>`).join("")}</div>`;
  },

  /* Pipeline funnel (HTML) - stages = [{ label, value, color, sub }] */
  funnel(stages) {
    const top = Math.max(1, ...stages.map(s => s.value));
    return `<div class="funnel">${stages.map(s => `
      <div class="funnel-row">
        <div class="funnel-bar" style="--w:${Math.max(8, (s.value / top) * 100)}%;--c:${s.color}">
          <span>${esc(s.label)}</span><b>${s.value}</b>
        </div>
        <span class="funnel-sub">${esc(s.sub || "")}</span>
      </div>`).join("")}</div>`;
  },

  /* Small circular score gauge for lead scoring */
  gauge(score, color) {
    const r = 34, c = 2 * Math.PI * r, len = (score / 100) * c;
    return `<svg viewBox="0 0 80 80" class="gauge">
      <circle cx="40" cy="40" r="${r}" fill="none" stroke="var(--track)" stroke-width="8"/>
      <circle cx="40" cy="40" r="${r}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round"
        stroke-dasharray="${len} ${c}" transform="rotate(-90 40 40)"/>
      <text x="40" y="46" text-anchor="middle">${score}</text>
    </svg>`;
  }
};
