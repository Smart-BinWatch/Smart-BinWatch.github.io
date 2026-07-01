// ─────────────────────────────────────────────────────────────────────
// BinWatch — reads your Firebase Realtime Database over its public REST
// endpoint. No API key, no config, no build step. The database URL is a
// public identifier (safe to ship). Access is controlled by your database
// security rules — see database.rules.json (public read on `dustbins`).
// ─────────────────────────────────────────────────────────────────────
const DB_URL = 'https://automated-dustbin-system-default-rtdb.asia-southeast1.firebasedatabase.app';
const BINS_ENDPOINT = `${DB_URL}/dustbins.json`;
const POLL_MS = 5000; // refresh every 5 seconds

const LOW_BATTERY_THRESHOLD = 25; // percent
const FULL_FILL_THRESHOLD = 80;   // percent — colors the gauge red

let allBins = [];
let activeFilter = 'ALL';
let firstLoad = true;
let lastSignature = null; // detect real data changes to avoid re-render flicker

renderSkeletons(4);
poll();
setInterval(poll, POLL_MS);

/* ---------- data fetch ---------- */
async function poll() {
  try {
    const res = await fetch(BINS_ENDPOINT, { cache: 'no-store' });
    if (!res.ok) {
      if (res.status === 401) return fail('LOCKED', rulesHint());
      return fail('OFFLINE', `Server returned ${res.status}.`);
    }
    const data = await res.json();
    setConnState('live', 'LIVE');
    stampUpdated();

    const signature = JSON.stringify(data);
    if (signature === lastSignature) return; // nothing changed — skip re-render
    lastSignature = signature;

    allBins = Object.entries(data || {}).map(([id, v]) => normalizeBin(id, v));
    allBins.sort((a, b) => a.id.localeCompare(b.id));
    updateStats();
    renderGrid();
    firstLoad = false;
  } catch (err) {
    fail('OFFLINE', 'Network error — will retry.');
    console.error(err);
  }
}

function fail(label, msg) {
  setConnState('down', label);
  if (firstLoad) {
    document.getElementById('grid').innerHTML = `<p class="empty-state">${msg}</p>`;
  }
}

function rulesHint() {
  return `Reads are blocked by your database rules.<br>Publish the rules in <code>database.rules.json</code> so <code>dustbins</code> is readable.`;
}

/* ---------- normalize ---------- */
function normalizeBin(id, v) {
  v = v || {};
  const fill = clamp(num(v.fillLevel), 0, 100);
  const battery = clamp(num(v.batteryPercent), 0, 100);
  const rawStatus = (v.status || '').toString().toUpperCase();
  const isFull = v.binFull === true || fill >= 100 || rawStatus === 'FULL';
  let status = 'UNKNOWN';
  if (isFull) status = 'FULL';
  else if (rawStatus === 'AVAILABLE' || rawStatus === '') status = 'AVAILABLE';
  else status = rawStatus;

  const hasGeo = num(v.latitude) !== 0 || num(v.longitude) !== 0;

  return {
    id,
    fill,
    battery,
    batteryVoltage: num(v.batteryVoltage),
    solarCurrent: num(v.solarCurrent),
    latitude: num(v.latitude),
    longitude: num(v.longitude),
    hasGeo,
    binFull: isFull,
    status,
    lowBattery: battery <= LOW_BATTERY_THRESHOLD,
  };
}

function num(x) { const n = Number(x); return Number.isFinite(n) ? n : 0; }
function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

/* ---------- stats ---------- */
function updateStats() {
  const total = allBins.length;
  const available = allBins.filter(b => b.status === 'AVAILABLE').length;
  const full = allBins.filter(b => b.binFull).length;
  const avgBattery = total ? Math.round(allBins.reduce((s, b) => s + b.battery, 0) / total) : 0;

  animateNumber(document.getElementById('statTotal'), total);
  animateNumber(document.getElementById('statAvailable'), available);
  animateNumber(document.getElementById('statFull'), full);
  animateNumber(document.getElementById('statBattery'), avgBattery, '%');
}

function animateNumber(el, target, suffix = '') {
  if (!el) return;
  const start = parseInt(el.dataset.val || '0', 10);
  if (start === target) { el.textContent = target + suffix; return; }
  const dur = 600;
  const t0 = performance.now();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { el.textContent = target + suffix; el.dataset.val = target; return; }
  function step(now) {
    const p = Math.min(1, (now - t0) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(start + (target - start) * eased) + suffix;
    if (p < 1) requestAnimationFrame(step);
    else el.dataset.val = target;
  }
  requestAnimationFrame(step);
}

function stampUpdated() {
  const el = document.getElementById('connTime');
  if (el) {
    const t = new Date();
    el.textContent = t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
}

/* ---------- render ---------- */
function renderSkeletons(n) {
  document.getElementById('grid').innerHTML =
    Array.from({ length: n }, () => `<div class="skeleton"></div>`).join('');
}

function renderGrid() {
  const grid = document.getElementById('grid');
  const empty = document.getElementById('emptyState');
  const bins = allBins.filter(matchesFilter);

  if (!bins.length) {
    grid.innerHTML = '';
    empty.hidden = false;
    empty.textContent = allBins.length ? 'No bins match this filter right now.' : 'No bins found in the database yet.';
    return;
  }
  empty.hidden = true;
  grid.innerHTML = bins.map(cardHTML).join('');

  requestAnimationFrame(() => {
    grid.querySelectorAll('.tank-fill').forEach(el => { el.style.height = el.dataset.fill + '%'; });
    grid.querySelectorAll('.metric-bar-fill').forEach(el => { el.style.width = el.dataset.w + '%'; });
  });

  grid.querySelectorAll('.bin-card').forEach(card => {
    card.addEventListener('click', () => openDetail(card.dataset.id));
  });
}

function matchesFilter(b) {
  switch (activeFilter) {
    case 'AVAILABLE': return b.status === 'AVAILABLE';
    case 'FULL': return b.binFull;
    case 'LOW_BATTERY': return b.lowBattery;
    default: return true;
  }
}

function cardHTML(b) {
  const high = b.fill >= FULL_FILL_THRESHOLD || b.binFull;
  const statusText = b.status === 'AVAILABLE' ? 'Available' : b.binFull ? 'Full' : titleCase(b.status);
  const badgeClass = b.status === 'AVAILABLE' ? 'AVAILABLE' : b.binFull ? 'FULL' : 'UNKNOWN';

  return `
  <button class="bin-card" data-id="${b.id}" style="animation-delay:${Math.random() * 0.15}s">
    <div class="card-top">
      <span class="card-id">${b.id.toUpperCase()}</span>
      <span class="status-badge ${badgeClass}"><span class="status-led"></span>${statusText}</span>
    </div>
    <div class="card-body">
      <div class="tank">
        <div class="tank-frame">
          <div class="tank-fill ${high ? 'is-high' : ''}" data-fill="${b.fill}"><div class="wave"></div></div>
          <div class="tank-ticks"><span></span><span></span><span></span><span></span></div>
        </div>
        <div class="tank-label">${b.fill}%</div>
      </div>
      <div class="card-metrics">
        <div class="metric-row" title="Battery">
          <span class="metric-icon">${b.battery < 25 ? '🪫' : '🔋'}</span>
          <span class="metric-bar-track"><span class="metric-bar-fill ${b.lowBattery ? 'is-low' : ''}" data-w="${b.battery}"></span></span>
          <span class="metric-value">${b.battery}%</span>
        </div>
        <div class="metric-row" title="Battery voltage">
          <span class="metric-icon">⚡</span>
          <span class="metric-bar-track"><span class="metric-bar-fill" data-w="${clamp(b.batteryVoltage / 14 * 100, 0, 100)}" style="background:var(--mint)"></span></span>
          <span class="metric-value">${b.batteryVoltage.toFixed(1)}V</span>
        </div>
        <div class="metric-row" title="Solar current">
          <span class="metric-icon">☀️</span>
          <span class="metric-bar-track"><span class="metric-bar-fill" data-w="${clamp(b.solarCurrent / 2 * 100, 0, 100)}" style="background:var(--yellow)"></span></span>
          <span class="metric-value">${b.solarCurrent.toFixed(2)}A</span>
        </div>
      </div>
    </div>
    <div class="card-foot">
      <span>${b.hasGeo ? '📍 ' + b.latitude.toFixed(4) + ', ' + b.longitude.toFixed(4) : '📍 No fix'}</span>
      <span>Details →</span>
    </div>
  </button>`;
}

function titleCase(s) { return s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' '); }

/* ---------- detail modal ---------- */
const backdrop = document.getElementById('detailBackdrop');
const detailContent = document.getElementById('detailContent');
document.getElementById('detailClose').addEventListener('click', closeDetail);
backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeDetail(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDetail(); });

function openDetail(id) {
  const b = allBins.find(x => x.id === id);
  if (!b) return;
  const high = b.fill >= FULL_FILL_THRESHOLD || b.binFull;
  const statusText = b.status === 'AVAILABLE' ? 'Available' : b.binFull ? 'Full' : titleCase(b.status);
  const mapUrl = b.hasGeo ? `https://www.google.com/maps?q=${b.latitude},${b.longitude}` : null;

  detailContent.innerHTML = `
    <h2 class="detail-title" id="detailTitle">${b.id.toUpperCase()}</h2>
    <p class="detail-sub">STATUS · ${statusText.toUpperCase()}</p>
    <div class="detail-gauge-row">
      <div class="tank detail-tank">
        <div class="tank-frame">
          <div class="tank-fill ${high ? 'is-high' : ''}" style="height:0%"><div class="wave"></div></div>
          <div class="tank-ticks"><span></span><span></span><span></span><span></span></div>
        </div>
        <div class="tank-label">${b.fill}%</div>
      </div>
      <div class="detail-stats">
        <div><div class="detail-stat-label">Fill level</div><div class="detail-stat-value" style="color:${high ? 'var(--orange)' : 'var(--mint)'}">${b.fill}%</div></div>
        <div><div class="detail-stat-label">Battery</div><div class="detail-stat-value" style="color:${b.lowBattery ? 'var(--orange)' : 'var(--offwhite)'}">${b.battery}%</div></div>
      </div>
    </div>
    <div class="detail-grid">
      <div class="detail-card"><div class="detail-card-label">Battery voltage</div><div class="detail-card-value">${b.batteryVoltage.toFixed(2)} V</div></div>
      <div class="detail-card"><div class="detail-card-label">Solar current</div><div class="detail-card-value">${b.solarCurrent.toFixed(2)} A</div></div>
      <div class="detail-card"><div class="detail-card-label">Latitude</div><div class="detail-card-value">${b.hasGeo ? b.latitude.toFixed(5) : '—'}</div></div>
      <div class="detail-card"><div class="detail-card-label">Longitude</div><div class="detail-card-value">${b.hasGeo ? b.longitude.toFixed(5) : '—'}</div></div>
    </div>
    ${mapUrl ? `<a class="detail-map-link" href="${mapUrl}" target="_blank" rel="noopener">Open location in Maps</a>`
             : `<p style="text-align:center;color:var(--steel);font-family:var(--font-mono);font-size:12px;margin-top:16px">No GPS fix reported yet</p>`}
  `;
  backdrop.hidden = false;
  requestAnimationFrame(() => {
    const f = detailContent.querySelector('.tank-fill');
    if (f) f.style.height = b.fill + '%';
  });
}

function closeDetail() { backdrop.hidden = true; }

/* ---------- filters ---------- */
document.querySelectorAll('.chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.chip').forEach(c => {
      c.classList.remove('is-active');
      c.setAttribute('aria-selected', 'false');
    });
    chip.classList.add('is-active');
    chip.setAttribute('aria-selected', 'true');
    activeFilter = chip.dataset.filter;
    renderGrid();
  });
});

/* ---------- connection pill ---------- */
function setConnState(state, label) {
  const dot = document.getElementById('connDot');
  const lbl = document.getElementById('connLabel');
  dot.classList.remove('live', 'down');
  if (state === 'live') dot.classList.add('live');
  if (state === 'down') dot.classList.add('down');
  lbl.textContent = label;
}

/* ---------- PWA install ---------- */
let deferredPrompt = null;
const installBtn = document.getElementById('installBtn');
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  installBtn.hidden = false;
});
installBtn.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  installBtn.hidden = true;
});
window.addEventListener('appinstalled', () => { installBtn.hidden = true; });

/* ---------- service worker ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
