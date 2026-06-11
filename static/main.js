/* Maslanka Garden Intelligence — main.js v13 (AI growth stage) */
'use strict';

// ── Utils ──────────────────────────────────────────────────────────────────
function $(id) { return document.getElementById(id); }
function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso.includes('T') ? iso : iso + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
function today() { return new Date().toISOString().slice(0, 10); }
function daysSince(isoDate) {
  if (!isoDate) return null;
  const d = new Date(isoDate.includes('T') ? isoDate : isoDate + 'T00:00:00');
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}
async function api(path, opts = {}) {
  const r = await fetch(path, opts);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

// ── Theme ──────────────────────────────────────────────────────────────────
$('btn-theme').addEventListener('click', () => {
  const dark = document.documentElement.classList.toggle('dark');
  localStorage.setItem('garden-theme', dark ? 'dark' : 'light');
});

// ── Tabs ───────────────────────────────────────────────────────────────────
document.querySelectorAll('.tab-btn').forEach(b =>
  b.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.tab-section').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    $('tab-' + b.dataset.tab).classList.add('active');
    if (b.dataset.tab === 'report') loadReport();
  })
);

// ── Plant metadata (dynamic — populated from /api/plants) ─────────────────
let userPlants = [];

// ── Invasive species data (common North American invasives) ────────────────
const INVASIVES = [
  // ── Wisconsin Plants ──────────────────────────────────────────────────────
  { name: 'Garlic Mustard',        latin: 'Alliaria petiolata',       emoji: '🌿', active: [3,4,5,6],        wi: true, tip: 'Pull before seed set in May/June. Bag and trash — do not compost. A single plant can produce 600+ seeds.' },
  { name: 'Common Buckthorn',      latin: 'Rhamnus cathartica',       emoji: '🌲', active: [4,5,6,7,8,9,10,11], wi: true, tip: 'Cut stumps and treat immediately with herbicide. Seeds spread by birds. Major problem in SE Wisconsin.' },
  { name: 'Japanese Barberry',     latin: 'Berberis thunbergii',      emoji: '🍂', active: [4,5,6,7,8,9,10],  wi: true, tip: 'Remove before berries drop in fall. Wear heavy gloves — thorns are sharp. Creates tick habitat.' },
  { name: 'Creeping Charlie',      latin: 'Glechoma hederacea',       emoji: '🍀', active: [4,5,6,7,8,9,10],  wi: true, tip: 'Pull in spring/fall when soil is moist. Dense mats crowd out lawn and gardens.' },
  { name: 'Purple Loosestrife',    latin: 'Lythrum salicaria',        emoji: '💜', active: [6,7,8],           wi: true, tip: 'Remove before seed set in August. Chokes wetland habitats along Lake Michigan shore.' },
  { name: 'Wild Parsnip',          latin: 'Pastinaca sativa',         emoji: '⚠️', active: [5,6,7],           wi: true, tip: 'DANGEROUS — sap causes severe phototoxic burns. Mow before flowering. Cover all skin.' },
  { name: 'Japanese Knotweed',     latin: 'Fallopia japonica',        emoji: '🌱', active: [4,5,6,7,8,9],    wi: true, tip: 'Cut repeatedly throughout season. Do not compost — fragments re-sprout. Extremely persistent.' },
  { name: 'Multiflora Rose',       latin: 'Rosa multiflora',          emoji: '🌹', active: [4,5,6,7,8,9],    wi: true, tip: 'Cut to ground repeatedly or dig roots. Blooms May–June. Classified as a noxious weed in Wisconsin.' },
  { name: 'Burning Bush',          latin: 'Euonymus alatus',          emoji: '🔴', active: [4,5,6,7,8,9,10], wi: true, tip: 'Remove before berries ripen in fall. Birds spread seeds widely — a common landscaping plant gone invasive.' },
  { name: 'Spotted Knapweed',      latin: 'Centaurea stoebe',         emoji: '🌾', active: [5,6,7,8,9],      wi: true, tip: 'Pull or mow before seed dispersal. Releases toxins (allelopathy) that kill nearby native plants.' },
  { name: 'Phragmites (Common)',   latin: 'Phragmites australis',     emoji: '🌾', active: [6,7,8,9,10],     wi: true, tip: 'Cut in summer, treat cut ends with herbicide. Very persistent along WI shorelines and ditches.' },
  { name: 'Tatarian Honeysuckle',  latin: 'Lonicera tatarica',        emoji: '🌸', active: [4,5,6,7,8,9,10], wi: true, tip: 'Cut stumps and treat with herbicide. Leafs out early, shading out native wildflowers in spring.' },
  { name: 'Oriental Bittersweet',  latin: 'Celastrus orbiculatus',    emoji: '🍊', active: [5,6,7,8,9],      wi: true, tip: 'Cut vines at base in spring/summer. Girdles and kills trees it climbs. Dig roots when possible.' },
  { name: 'Norway Maple',          latin: 'Acer platanoides',         emoji: '🍁', active: [4,5,6,7,8,9,10], wi: true, tip: 'Crowds out native sugar maples. Seeds heavily in May. Remove seedlings before establishment.' },
  // ── Wisconsin Insects & Pests ─────────────────────────────────────────────
  { name: 'Emerald Ash Borer',     latin: 'Agrilus planipennis',      emoji: '🪲', active: [5,6,7,8],        wi: true, tip: 'Kills all ash species. Look for D-shaped exit holes, S-shaped galleries, canopy dieback. Report to WI DNR.' },
  { name: 'Spongy Moth (LDD)',     latin: 'Lymantria dispar',         emoji: '🦋', active: [5,6,7],          wi: true, tip: 'Defoliates oaks and other hardwoods. Egg masses look like tan felt. Scrape into soapy water in fall/winter.' },
  { name: 'Spotted Lanternfly',    latin: 'Lycorma deliculatula',     emoji: '🔴', active: [7,8,9,10],       wi: true, tip: 'NOT YET IN WI — but spreading fast. Kills grapes, hops, apples. If spotted, report immediately to WI DATCP.' },
];

// ── State ──// ── State ──────────────────────────────────────────────────────────────────
let gardenData = null;
let wateringData = null;
let wateringLog = [];
let mowingLog = [];
let fertilizerLog = [];
let allPhotos = {};

// ── Load all ───────────────────────────────────────────────────────────────
async function loadAll() {
  try {
    [userPlants, gardenData, wateringData, wateringLog, mowingLog, allPhotos, fertilizerLog] = await Promise.all([
      api('/api/plants'),
      api('/api/garden'),
      api('/api/watering'),
      api('/api/watering_log'),
      api('/api/mowing_log'),
      api('/api/all_photos'),
      api('/api/fertilizer_log').catch(() => []),
    ]);
    populatePlantSelects();
    $('today-loading').style.display = 'none';
    $('today-content').style.display = '';
    renderToday();
    renderWatering();
    renderMowing();
    renderPlants();
    renderInvasive();
  } catch (e) {
    $('today-loading').textContent = 'Failed to load: ' + e.message;
  }
}

function populatePlantSelects() {
  const opts = userPlants.map(p => `<option value="${p.key}">${p.icon} ${p.name}</option>`).join('');
  // Watering tab form
  const wlPlant = $('wl-plant');
  if (wlPlant) wlPlant.innerHTML = opts;
  // Modal water form
  const mwPlant = $('mw-plant');
  if (mwPlant) mwPlant.innerHTML = opts;
}

// ══ TODAY TAB ═════════════════════════════════════════════════════════════════

function renderToday() {
  const g = gardenData;

  // Location strip
  $('location-text').textContent = g.location || 'Port Washington, WI 53074 — Zone 5b';
  const today0 = (g.schedule || [])[0] || {};
  $('location-sub').textContent = 'Fetched ' + (g.fetched || '') +
    (today0.tmax_f ? ' · Today ' + Math.round(today0.tmin_f) + '°–' + Math.round(today0.tmax_f) + '°F ' + (today0.icon || '') : '');

  const frost = g.frost || {};
  const frostEl = $('frost-badge');
  frostEl.textContent = '❄ ' + (frost.label || 'No frost risk');
  frostEl.className = 'frost-badge' + (frost.risk !== 'NONE' ? ' frost-warn' : '');

  // Hero: Mowing
  const mow = g.mowing || {};
  const daysM = mow.days_since;
  $('hero-mow-val').textContent = daysM !== null && daysM !== undefined ? daysM + ' days ago' : 'Not logged';
  $('hero-mow-sub').textContent = mow.message || mow.status || '';
  const heroMow = $('hero-mow');
  heroMow.className = 'hero-card' + (mow.status === 'OVERDUE' ? ' hero-danger' : (mow.status === 'DUE_SOON' ? ' hero-alert' : ''));

  // Hero: Water today
  const plants = g.plants || [];
  const needWater = plants.filter(p => p.water_now);
  $('hero-water-val').textContent = needWater.length > 0
    ? needWater.map(p => p.icon + ' ' + p.name.replace('Wildflowers','Flowers')).join(', ')
    : '✅ All good';
  $('hero-water-sub').textContent = needWater.length > 0 ? needWater.length + ' plant(s) need water today' : 'No watering needed today';
  $('hero-water').className = 'hero-card' + (needWater.length > 0 ? ' hero-alert' : '');

  // Hero: Weather
  const todaySched = (g.schedule || [])[0] || {};
  $('hero-weather-val').textContent = todaySched.tmax_f != null
    ? Math.round(todaySched.tmin_f) + '°F – ' + Math.round(todaySched.tmax_f) + '°F'
    : '—';
  $('hero-weather-sub').textContent =
    (todaySched.rain_in > 0 ? todaySched.rain_in.toFixed(2) + '" rain · ' : '') +
    (todaySched.rain_prob ? todaySched.rain_prob + '% chance' : 'No rain expected');

  // Rain pills
  const r7 = g.rain_7d != null ? g.rain_7d.toFixed(2) + '" past 7 days' : null;
  const r3 = g.rain_3d_ahead != null ? g.rain_3d_ahead.toFixed(2) + '" next 3 days' : null;
  const r14 = g.rain_14d != null ? g.rain_14d.toFixed(2) + '" past 14 days' : null;
  $('rain-pill-7d').textContent = '🌧 ' + (r7 || '—');
  $('rain-pill-3d').textContent = '⛅ ' + (r3 || '—');
  $('rain-pill-14d').textContent = '📅 ' + (r14 || '—');
  if (g.rain_3d_ahead > 0.5) $('rain-pill-3d').classList.add('pill-ok');
  if (g.rain_7d < 0.5) $('rain-pill-7d').classList.add('pill-warn');

  // 7-day strip
  renderWeekStrip(g.schedule || []);

  // Plants
  renderPlantCards(plants);

  // Soil moisture
  const sm = g.soil_moisture || {};
  setSoilBar('soil-surface', sm.top_1cm);
  setSoilBar('soil-shallow', sm.top_3cm);
  setSoilBar('soil-root', sm.top_9cm);
}

function renderWeekStrip(schedule) {
  const strip = $('week-strip');
  strip.innerHTML = schedule.slice(0, 7).map((d, i) => {
    const dt = new Date(d.date + 'T00:00:00');
    const dayName = dt.toLocaleDateString('en-US', { weekday: 'short' });
    const prob = d.rain_prob || 0;
    const rainIn = d.rain_in || 0;
    // Rain label: show amount if non-zero, else probability if >20%
    const rainStr = rainIn > 0.01 ? rainIn.toFixed(2) + '"' : (prob > 20 ? prob + '%' : '');
    // Rain probability bar
    const probBar = `<div class="week-day-rain-bar-wrap"><div class="week-day-rain-bar" style="width:${prob}%"></div></div>`;
    const rainLabel = rainStr ? `<div class="week-day-rain-label">${rainIn > 0.01 ? '🌧' : '💧'} ${rainStr}</div>` : '<div class="week-day-rain-label"></div>';

    // Watering dots — dynamic per-plant from wateringData.schedules
    let dots = '';
    if (wateringData && wateringData.schedules && userPlants.length) {
      userPlants.slice(0, 5).forEach(p => {
        const ps = wateringData.schedules[p.key];
        const dayData = ps ? ps.schedule[i] : null;
        const needsWater = dayData ? dayData.decision === 'WATER' : false;
        dots += `<div class="water-dot ${needsWater ? 'needs-water' : 'no-water'}" title="${needsWater ? 'Water ' + p.name : p.name + ' OK'}"></div>`;
      });
    } else {
      const dL = d.water_lawn   ? '<div class="water-dot needs-water" title="Water lawn"></div>'   : '<div class="water-dot no-water"></div>';
      const dA = d.water_azalea ? '<div class="water-dot needs-water" title="Water azaleas"></div>' : '<div class="water-dot no-water"></div>';
      const dF = d.water_flowers !== undefined ? (d.water_flowers ? '<div class="water-dot needs-water" title="Water flowers"></div>' : '<div class="water-dot no-water"></div>') : '';
      dots = dL + dA + dF;
    }

    return `<div class="week-day">
      <div class="week-day-name">${dayName}</div>
      <div class="week-day-icon">${d.icon || '☀️'}</div>
      <div class="week-day-temp">${Math.round(d.tmin_f)}°–${Math.round(d.tmax_f)}°</div>
      ${probBar}
      ${rainLabel}
      <div class="week-water-dots">${dots}</div>
    </div>`;
  }).join('');
}

function setSoilBar(rowId, value) {
  const pctEl = $(rowId + '-pct');
  const barEl = $(rowId + '-bar');
  const intEl = $(rowId + '-int');
  if (value == null) { pctEl.textContent = '—'; return; }
  const pct = Math.min(100, Math.max(0, Math.round(value)));
  pctEl.textContent = pct + '%';
  barEl.style.width = pct + '%';
  // Soil moisture interpretation: <15=dry, 15-25=low, 25-40=ok, >40=wet
  barEl.className = 'soil-bar-fill';
  let cls, label;
  if (pct < 15) { cls = 'soil-dry'; label = 'Very Dry'; }
  else if (pct < 25) { cls = 'soil-low'; label = 'Low'; }
  else if (pct < 40) { cls = 'soil-ok'; label = 'Good'; }
  else { cls = 'soil-wet'; label = 'Saturated'; }
  barEl.classList.add(cls);
  intEl.textContent = label;
  intEl.className = 'soil-interpretation ' + cls.replace('soil-', '');
}

function renderPlantCards(plants) {
  const container = $('plant-grid');
  container.innerHTML = '';
  plants.forEach(p => {
    const key = p.key || p.name.toLowerCase().replace(/\s+/g, '_');
    const photos = allPhotos[key] || [];
    const lastWatered = getLastWatered(key);
    const daysAgo = lastWatered ? daysSince(lastWatered) : null;
    const deficit = p.deficit || 0;
    // Gauge: % of need filled. 0% = fully deficit, 100% = satisfied
    const fillPct = p.water_now ? Math.min(100, Math.round((deficit / Math.max(deficit, 0.1)) * 100)) : 100;
    const gaugeColor = p.status === 'GOOD' ? 'var(--gauge-ok)' : p.status === 'DRY' ? 'var(--gauge-dry)' : 'var(--gauge-warn)';
    const statusCls = p.status === 'GOOD' ? 'status-good' : p.status === 'DRY' ? 'status-dry' : 'status-needs-water';
    const statusLabel = p.water_now ? `💧 Water Now (${p.deficit.toFixed(2)}" deficit)` : '✅ Looking Good';
    const statusGaugeCls = p.status === 'GOOD' ? 'good' : p.status === 'DRY' ? 'dry' : 'warn';
    const thumb = photos.length > 0 ? `/static/photos/${photos[photos.length-1].filename}` : null;
    const r = 28; const circ = 2 * Math.PI * r;
    const arc = circ * (p.water_now ? Math.min(1, deficit) : 0);

    container.innerHTML += `
      <div class="plant-card ${statusCls}">
        ${thumb
          ? `<div class="plant-thumb" style="background-image:url('${thumb}')"></div>`
          : `<div class="plant-thumb-empty">${p.icon || '🌱'}</div>`}
        <div class="plant-card-body">
          <div class="plant-name-row">
            <div class="plant-name">${p.icon || ''} ${p.name}</div>
          </div>
          <div class="plant-sci">${p.sci || ''}</div>
          <div class="water-gauge-row">
            <div class="gauge-mini-wrap">
              <svg class="gauge-svg" viewBox="0 0 72 72" width="64" height="64">
                <circle class="gauge-track" cx="36" cy="36" r="${r}" />
                <circle class="gauge-fill" cx="36" cy="36" r="${r}"
                  stroke="${gaugeColor}"
                  stroke-dasharray="${p.water_now ? circ * Math.min(1, deficit / Math.max(p.need_in, 0.1)) : 0} ${circ}"
                  transform="rotate(-90 36 36)" />
                <text class="gauge-text" x="36" y="37">${p.water_now ? p.deficit.toFixed(1) + '"' : '✓'}</text>
              </svg>
            </div>
            <div class="gauge-info">
              <div class="gauge-status ${statusGaugeCls}">${statusLabel}</div>
              <div class="gauge-detail">
                ${p.water_now
                  ? `Need: ${p.need_in}" · Rain 7d: ${p.rain_7d}"${p.manual_in > 0 ? ' · Manual: ' + p.manual_in + '"' : ''}`
                  : `Rain 7d: ${p.rain_7d}"${p.manual_in > 0 ? ' · Manual: ' + p.manual_in + '"' : ''} · Effective: ${p.effective_rain}"`}
              </div>
            </div>
          </div>
          <div class="plant-tip">${p.tip || ''}</div>
          <div class="plant-last-watered">
            ${daysAgo !== null ? `Last watered ${daysAgo} day${daysAgo !== 1 ? 's' : ''} ago` : 'No watering logged'}
          </div>
        </div>
      </div>`;
  });
}

function getLastWatered(key) {
  const entries = wateringLog.filter(e => e.plant === key);
  if (!entries.length) return null;
  return entries.sort((a, b) => b.date.localeCompare(a.date))[0].date;
}

// ══ WATERING TAB ══════════════════════════════════════════════════════════════

function renderWatering() {
  renderWaterScheduleTable();
  renderWaterLog();
  renderRainChart();
}

function renderWaterScheduleTable() {
  const w = wateringData;
  if (!w || !w.schedules) return;
  // Only show plants the user has AND the dashboard has schedule data for
  const plantKeys = userPlants.map(p => p.key).filter(k => w.schedules[k]);
  const plantNames = Object.fromEntries(userPlants.map(p => [p.key, p.icon + ' ' + p.name]));

  const firstKey = plantKeys.find(k => w.schedules[k]);
  if (!firstKey) return;
  const days = w.schedules[firstKey].schedule.slice(0, 7);

  const table = $('water-schedule-table');
  const thead = table.querySelector('thead tr');
  thead.innerHTML = '<th>Plant</th>' + days.map(d => {
    const dt = new Date(d.date + 'T00:00:00');
    return `<th>${dt.toLocaleDateString('en-US',{weekday:'short'})}<br><small>${dt.toLocaleDateString('en-US',{month:'short',day:'numeric'})}</small></th>`;
  }).join('');

  const tbody = table.querySelector('tbody');
  tbody.innerHTML = plantKeys.filter(k => w.schedules[k]).map(k => {
    const sched = w.schedules[k].schedule.slice(0, 7);
    return `<tr>
      <td>${plantNames[k]}</td>
      ${sched.map(d => {
        if (d.decision === 'WATER') return `<td class="sched-water" title="${d.reason || ''}">💧</td>`;
        if (d.rain_in > 0) return `<td class="sched-skip" title="${d.reason || ''}">🌧</td>`;
        return `<td class="sched-skip" title="${d.reason || ''}">✓</td>`;
      }).join('')}
    </tr>`;
  }).join('');
}

function renderWaterLog() {
  const section = $('watering-history-section');
  const tbody = $('water-log-table').querySelector('tbody');
  const sorted = [...wateringLog].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  const plantNames = Object.fromEntries(userPlants.map(p => [p.key, p.icon + ' ' + p.name]));

  if (section) section.style.display = sorted.length === 0 ? 'none' : '';

  tbody.innerHTML = sorted.length === 0
    ? '<tr><td colspan="5" class="empty-row">No entries yet.</td></tr>'
    : sorted.map(e => {
        const idx = wateringLog.indexOf(e);
        return `<tr>
          <td>${fmtDate(e.date)}</td>
          <td>${plantNames[e.plant] || e.plant}</td>
          <td>${e.amount_in != null ? e.amount_in + '"' : '—'}</td>
          <td>${e.note || '—'}</td>
          <td><button class="del-btn" data-log="water" data-idx="${idx}">✕</button></td>
        </tr>`;
      }).join('');
}

function renderRainChart() {
  const g = gardenData;
  if (!g || !g.precip_history) return;
  const history = g.precip_history;
  if (!history.length) return;
  const maxRain = Math.max(...history.map(d => d.precip_in || 0), 0.01);
  const container = $('rain-chart');
  container.innerHTML = '<div class="rain-bar-chart">' +
    history.map(d => {
      const pct = Math.min(100, ((d.precip_in || 0) / maxRain) * 100);
      const dt = new Date((d.date || '') + 'T00:00:00');
      const label = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return `<div class="rain-col">
        <div class="rain-bar-wrap"><div class="rain-bar" style="height:${Math.max(2,pct)}%"></div></div>
        <div class="rain-val">${(d.precip_in || 0).toFixed(2)}"</div>
        <div class="rain-day">${label}</div>
      </div>`;
    }).join('') + '</div>';
}

$('wl-date').value = today();
$('water-log-form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('.log-btn');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    await api('/api/watering_log', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        plant: $('wl-plant').value, date: $('wl-date').value,
        amount_in: parseFloat($('wl-amount').value) || null,
        note: $('wl-note').value.trim(),
      }),
    });
    wateringLog = await api('/api/watering_log');
    renderWaterLog();
    $('wl-note').value = ''; $('wl-amount').value = '';
    btn.textContent = '✓ Logged!';
    setTimeout(() => { btn.textContent = 'Log Watering Event'; btn.disabled = false; }, 2000);
  } catch { btn.textContent = 'Error'; btn.disabled = false; }
});

// ══ MOWING TAB ════════════════════════════════════════════════════════════════

function renderMowing() {
  renderMowStatus();
  renderMowStrip();
  renderMowLog();
  renderFertilizer();
  renderFertilizerLog();
}

function renderMowStatus() {
  const mow = (gardenData || {}).mowing || {};
  const days = mow.days_since;
  const daysEl = $('mow-days');
  daysEl.textContent = days !== null && days !== undefined ? days : '—';
  daysEl.className = 'mow-days' + (mow.status === 'OVERDUE' ? ' overdue' : (days !== null && days > 5 ? ' due-soon' : ''));
  const badge = $('mow-status-badge');
  badge.textContent = mow.status || '—';
  badge.className = 'mow-status-badge ' +
    (mow.status === 'OVERDUE' ? 'badge-danger' : mow.status === 'DUE_SOON' ? 'badge-warn' : 'badge-ok');
  $('mow-msg').textContent = mow.message || '';
  $('mow-best-day').textContent = mow.best_day
    ? 'Best day to mow: ' + fmtDate(mow.best_day)
    : (mow.last_mow ? 'Last mow: ' + fmtDate(mow.last_mow) : '');
}

function renderMowStrip() {
  const g = gardenData;
  if (!g || !g.lawn_week) return;
  const strip = $('mow-strip');
  strip.innerHTML = g.lawn_week.slice(0, 7).map(d => {
    const dt = new Date(d.date + 'T00:00:00');
    const good = d.mow && d.mow.status === 'GOOD';
    const reason = (d.mow || {}).reason || '';
    const icon = good ? '✅' : (reason.toLowerCase().includes('rain') || reason.toLowerCase().includes('wet') ? '🌧' : '—');
    return `<div class="mow-day ${good ? 'mow-good' : 'mow-bad'}" title="${reason}">
      <div class="mow-day-name">${dt.toLocaleDateString('en-US',{weekday:'short'})}</div>
      <div class="mow-day-date">${dt.toLocaleDateString('en-US',{month:'short',day:'numeric'})}</div>
      <div class="mow-day-badge">${good ? 'MOW' : (reason.toLowerCase().includes('rain') ? 'WET' : 'SKIP')}</div>
      <div class="mow-day-icon">${icon}</div>
    </div>`;
  }).join('');
}

function renderMowLog() {
  const tbody = $('mow-log-table').querySelector('tbody');
  const sorted = [...mowingLog].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  tbody.innerHTML = sorted.length === 0
    ? '<tr><td colspan="3" class="empty-row">No mow entries yet.</td></tr>'
    : sorted.map(e => {
        const idx = mowingLog.indexOf(e);
        return `<tr>
          <td>${fmtDate(e.date)}</td>
          <td>${e.note || '—'}</td>
          <td><button class="del-btn" data-log="mow" data-idx="${idx}">✕</button></td>
        </tr>`;
      }).join('');
}

function renderFertilizer() {
  const fert = (gardenData || {}).fertilizer || {};
  const card = $('fert-card');
  if (!card) return;
  const status = (fert.status || 'UNKNOWN').toLowerCase();
  let badgeCls = 'unknown';
  if (status === 'due' || status === 'overdue') badgeCls = 'due';
  else if (status === 'ok' || status === 'good') badgeCls = 'ok';
  $('fert-status-badge').textContent = fert.status || 'UNKNOWN';
  $('fert-status-badge').className = 'fert-badge ' + badgeCls;
  $('fert-msg').textContent = fert.message || '';
  const nw = fert.next_window;
  $('fert-next').textContent = nw ? `Next: ${nw.name} (${nw.date}) — ${nw.note || ''}` : '';
}

$('ml-date').value = today();
$('mow-log-form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('.log-btn');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    await api('/api/mowing_log', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ date: $('ml-date').value, note: $('ml-note').value.trim() }),
    });
    [mowingLog, gardenData] = await Promise.all([api('/api/mowing_log'), api('/api/garden')]);
    renderMowStatus(); renderMowStrip(); renderMowLog();
    renderPlantCards(gardenData.plants || []);
    $('ml-note').value = '';
    btn.textContent = '✓ Logged!';
    setTimeout(() => { btn.textContent = 'Log Mow'; btn.disabled = false; }, 2000);
  } catch { btn.textContent = 'Error'; btn.disabled = false; }
});

// ══ PLANTS & PHOTOS ═══════════════════════════════════════════════════════════

function renderPlants() {
  const container = $('plants-container');
  container.innerHTML = '';

  if (!userPlants.length) {
    container.innerHTML = '<p class="section-blurb">No plants yet. Add your first plant below!</p>';
    return;
  }

  userPlants.forEach(m => {
    const key = m.key;
    const photos = allPhotos[key] || [];
    const sec = document.createElement('div');
    sec.className = 'plant-section';
    sec.id = 'plant-sec-' + key;
    sec.innerHTML = `
      <div class="plant-section-header">
        <div style="flex:1">
          <div class="plant-section-name">${m.icon} ${m.name}</div>
          <div class="plant-section-sci">${m.sci || ''}</div>
          <div class="plant-section-desc">${m.desc || ''}</div>
        </div>
        <div class="plant-section-actions">
          <label class="upload-btn-label">
            📷 Add Photo
            <input type="file" accept="image/*" capture="environment" class="photo-input" data-plant="${key}" style="display:none">
          </label>
          <button class="edit-water-btn" data-key="${key}" data-water="${m.water_per_week_in}" title="Edit water need">💧 ${m.water_per_week_in}" /wk</button>
          <button class="remove-plant-btn" data-key="${key}" title="Remove plant">✕ Remove</button>
        </div>
      </div>
      <div class="growth-timeline-wrap" id="growth-timeline-${key}">${renderGrowthTimeline(key, photos)}</div>
      <div class="photo-grid" id="photo-grid-${key}">${renderPhotoGrid(key, photos)}</div>
      <div class="upload-status" id="upload-status-${key}"></div>
    `;
    container.appendChild(sec);
  });

  document.querySelectorAll('.photo-input').forEach(inp => inp.addEventListener('change', handlePhotoUpload));
  attachPhotoDeleteHandlers();

  // Edit water buttons
  document.querySelectorAll('.edit-water-btn').forEach(btn => {
    btn.onclick = () => editPlantWater(btn.dataset.key, parseFloat(btn.dataset.water));
  });

  // Remove plant buttons
  document.querySelectorAll('.remove-plant-btn').forEach(btn => {
    btn.onclick = async () => {
      const key = btn.dataset.key;
      const plant = userPlants.find(p => p.key === key);
      if (!confirm(`Remove "${plant?.name || key}" from your plant list? Photos are kept.`)) return;
      try {
        await api('/api/plants/' + key, { method: 'DELETE' });
        userPlants = await api('/api/plants');
        populatePlantSelects();
        renderPlants();
        gardenData = await api('/api/garden');
        renderPlantCards(gardenData.plants || []);
        showToast(plant?.name + ' removed.');
      } catch { showToast('Remove failed.', 'error'); }
    };
  });
}

const STAGE_ORDER = ['Seedling','Vegetative','Budding','Flowering','Fruiting','Seeding','Dormant','Unhealthy'];

function stageBadge(p) {
  if (!p.stage) return '';
  const conf = (p.stage_confidence || 'low').toLowerCase();
  const cc = conf === 'high' ? 'sb-high' : conf === 'medium' ? 'sb-med' : 'sb-low';
  return `<div class="stage-badge ${cc}">${p.stage_emoji || '🌱'} ${p.stage}</div>`;
}

function renderPhotoGrid(key, photos) {
  if (!photos.length) return '<div class="no-photos">No photos yet — add the first one and I\'ll detect its growth stage 🌱</div>';
  const sorted = [...photos].sort((a, b) => (b.uploaded_at || '').localeCompare(a.uploaded_at || ''));
  return sorted.map(p => `
    <div class="photo-item" id="photo-${p.id}">
      <img src="/static/photos/${p.filename}" alt="${p.caption || ''}" loading="lazy" class="photo-img">
      ${stageBadge(p)}
      <button class="photo-del-btn" data-plant="${key}" data-photoid="${p.id}" title="Delete">✕</button>
      <div class="photo-meta">
        ${p.caption ? `<div class="photo-cap">${p.caption}</div>` : ''}
        ${p.stage_note ? `<div class="stage-note">💡 ${p.stage_note}</div>` : ''}
        <div class="photo-foot">
          <span class="photo-date">${p.uploaded_at ? fmtDate(p.uploaded_at.slice(0,10)) : ''}</span>
          <button class="analyze-btn" data-plant="${key}" data-photoid="${p.id}">
            ${p.stage ? '↻ Re-check' : '🔬 Detect stage'}
          </button>
        </div>
      </div>
    </div>`).join('');
}

function renderGrowthTimeline(key, photos) {
  const staged = photos.filter(p => p.stage && p.stage !== 'Unknown')
    .sort((a, b) => (a.uploaded_at || '').localeCompare(b.uploaded_at || ''));
  if (staged.length < 2) return '';
  const dots = staged.map(p => `
    <div class="gt-node" title="${(p.stage_note || '').replace(/"/g,'&quot;')}">
      <div class="gt-emoji">${p.stage_emoji || '🌱'}</div>
      <div class="gt-stage">${p.stage}</div>
      <div class="gt-date">${p.uploaded_at ? fmtDate(p.uploaded_at.slice(0,10)) : ''}</div>
    </div>`).join('<div class="gt-arrow">→</div>');
  return `<div class="growth-timeline"><div class="gt-label">🌿 Growth Timeline</div><div class="gt-track">${dots}</div></div>`;
}

let _pendingUpload = null;

async function handlePhotoUpload(e) {
  const file = e.target.files[0]; if (!file) return;
  _pendingUpload = { file, plant: e.target.dataset.plant };
  const preview = $('upload-photo-preview');
  if (preview) {
    const url = URL.createObjectURL(file);
    preview.innerHTML = `<img src="${url}" alt="" style="max-width:100%;max-height:140px;border-radius:8px;display:block">`;
  }
  if ($('upload-caption-input')) $('upload-caption-input').value = '';
  openModal('modal-upload-photo');
  e.target.value = '';
}

const uploadPhotoForm = $('modal-upload-photo-form');
if (uploadPhotoForm) uploadPhotoForm.addEventListener('submit', async e => {
  e.preventDefault();
  if (!_pendingUpload) return;
  const { file, plant } = _pendingUpload;
  const caption = ($('upload-caption-input') || {}).value || '';
  const btn = e.target.querySelector('.modal-save');
  btn.disabled = true; btn.textContent = '📷 Uploading & detecting stage…';
  const fd = new FormData();
  fd.append('photo', file); fd.append('caption', caption.trim());
  try {
    const res = await fetch('/api/photos/' + plant, { method: 'POST', body: fd });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Upload failed');
    allPhotos[plant] = await api('/api/photos/' + plant);
    refreshPhotoUI(plant);
    renderPlantCards((gardenData || {}).plants || []);
    closeModal('modal-upload-photo');
    const st = data.photo && data.photo.stage;
    showToast(st ? `${data.photo.stage_emoji || '🌱'} Photo added — ${st}!` : '📷 Photo added!');
    _pendingUpload = null;
  } catch (err) {
    showToast('Upload failed: ' + err.message, 'error');
  }
  btn.disabled = false; btn.textContent = 'Upload';
});

function refreshPhotoUI(plant) {
  const grid = $('photo-grid-' + plant);
  if (grid) grid.innerHTML = renderPhotoGrid(plant, allPhotos[plant]);
  const tl = $('growth-timeline-' + plant);
  if (tl) tl.innerHTML = renderGrowthTimeline(plant, allPhotos[plant]);
  attachPhotoDeleteHandlers();
}

function attachPhotoDeleteHandlers() {
  document.querySelectorAll('.photo-del-btn').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Delete this photo?')) return;
      const { plant, photoid } = btn.dataset;
      try {
        await api('/api/photos/' + plant + '/' + photoid, { method: 'DELETE' });
        allPhotos[plant] = await api('/api/photos/' + plant);
        refreshPhotoUI(plant);
        renderPlantCards((gardenData || {}).plants || []);
      } catch { alert('Delete failed.'); }
    };
  });

  // Detect / re-check growth stage
  document.querySelectorAll('.analyze-btn').forEach(btn => {
    btn.onclick = async () => {
      const { plant, photoid } = btn.dataset;
      const orig = btn.textContent;
      btn.disabled = true; btn.textContent = '🔬 Analyzing…';
      try {
        const r = await api('/api/photos/' + plant + '/' + photoid + '/analyze', { method: 'POST' });
        allPhotos[plant] = await api('/api/photos/' + plant);
        refreshPhotoUI(plant);
        showToast(r.ok ? '🌱 Growth stage detected!' : (r.error || 'Analysis unavailable'), r.ok ? 'success' : 'error');
      } catch {
        btn.disabled = false; btn.textContent = orig;
        showToast('Analysis failed.', 'error');
      }
    };
  });
}

// ══ INVASIVE SPECIES ══════════════════════════════════════════════════════════

function renderInvasive() {
  const month = new Date().getMonth() + 1;
  $('invasive-grid').innerHTML = INVASIVES.map(inv => {
    const active = inv.active.includes(month);
    return `<div class="invasive-card ${active ? 'invasive-active' : ''}">
      <div class="invasive-icon">${inv.emoji}</div>
      <div class="invasive-name">${inv.name}</div>
      <div class="invasive-latin">${inv.latin}</div>
      <div class="invasive-badge ${active ? 'badge-active' : 'badge-dormant'}">${active ? '⚠ ACTIVE NOW' : '○ DORMANT'}</div>
      <div class="invasive-tip">${inv.tip}</div>
    </div>`;
  }).join('');
}

// ══ DAILY REPORT ══════════════════════════════════════════════════════════════

let reportLoaded = false;
async function loadReport(force) {
  if (reportLoaded && !force) return; reportLoaded = true;
  $('report-loading').style.display = '';
  $('report-content').style.display = 'none';
  try {
    const data = await api('/api/daily_report');
    $('report-loading').style.display = 'none';
    $('report-content').style.display = '';
    $('report-ts').textContent = 'Generated ' + new Date(data.generated).toLocaleString();
    renderReport(data.garden);
  } catch (e) { $('report-loading').textContent = 'Could not load report: ' + e.message; }
}

function renderReport(g) {
  if (!g) return;
  const mow = g.mowing || {};
  const plants = g.plants || [];
  const sm = g.soil_moisture || {};
  const fert = g.fertilizer || {};
  const frost = g.frost || {};
  const todaySched = (g.schedule || [])[0] || {};

  const sections = [];

  // Overview
  sections.push(`<div class="report-section">
    <h3 class="report-sh">📍 Location &amp; Conditions</h3>
    <p style="font-size:13px;color:var(--text2);margin-bottom:12px">${g.location || ''}</p>
    <div class="report-grid-2">
      <div class="report-stat"><div class="rs-val">${todaySched.tmax_f != null ? Math.round(todaySched.tmin_f)+'°–'+Math.round(todaySched.tmax_f)+'°F' : '—'}</div><div class="rs-lbl">Today's Range</div></div>
      <div class="report-stat"><div class="rs-val">${g.rain_7d != null ? g.rain_7d.toFixed(2)+'"' : '—'}</div><div class="rs-lbl">Rain Past 7 Days</div></div>
      <div class="report-stat"><div class="rs-val">${g.rain_3d_ahead != null ? g.rain_3d_ahead.toFixed(2)+'"' : '—'}</div><div class="rs-lbl">Rain Next 3 Days</div></div>
      <div class="report-stat"><div class="rs-val">${sm.top_9cm != null ? Math.round(sm.top_9cm)+'%' : '—'}</div><div class="rs-lbl">Root Zone Moisture</div></div>
    </div>
    <div class="report-row" style="margin-top:12px">
      <span class="report-badge ${frost.risk === 'NONE' ? 'rbadge-ok' : 'rbadge-warn'}">❄ ${frost.label || 'No frost risk'}</span>
    </div>
  </div>`);

  // Soil moisture detail
  const locLabel = appSettings ? (appSettings.city || 'Your Location') + (appSettings.state ? ', ' + appSettings.state.slice(0,2).toUpperCase() : '') : (g.location || 'Your Location');
  sections.push(`<div class="report-section">
    <h3 class="report-sh">🌍 Soil Moisture — Open-Meteo ERA5 · ${locLabel}</h3>
    <div class="report-grid-2">
      <div class="report-stat"><div class="rs-val">${sm.top_1cm != null ? sm.top_1cm.toFixed(1)+'%' : '—'}</div><div class="rs-lbl">Surface (0–1 cm)</div></div>
      <div class="report-stat"><div class="rs-val">${sm.top_3cm != null ? sm.top_3cm.toFixed(1)+'%' : '—'}</div><div class="rs-lbl">Shallow (1–3 cm)</div></div>
      <div class="report-stat"><div class="rs-val">${sm.top_9cm != null ? sm.top_9cm.toFixed(1)+'%' : '—'}</div><div class="rs-lbl">Root Zone (3–9 cm)</div></div>
      <div class="report-stat"><div class="rs-val">${sm.top_9cm != null ? (sm.top_9cm < 15 ? 'Very Dry' : sm.top_9cm < 25 ? 'Low' : sm.top_9cm < 40 ? 'Good' : 'Saturated') : '—'}</div><div class="rs-lbl">Status</div></div>
    </div>
  </div>`);

  // Lawn/Mowing
  sections.push(`<div class="report-section">
    <h3 class="report-sh">🌿 Lawn &amp; Mowing</h3>
    <div class="report-row">
      <span class="report-badge ${mow.status === 'OVERDUE' ? 'rbadge-danger' : mow.status === 'DUE_SOON' ? 'rbadge-warn' : 'rbadge-ok'}">${mow.status || '—'}</span>
      <span style="font-size:13px;color:var(--text2)">${mow.message || ''}</span>
    </div>
    ${mow.best_day ? `<p class="report-detail">Best mow day: ${fmtDate(mow.best_day)}</p>` : ''}
  </div>`);

  // Plants
  const plantRows = plants.map(p => {
    const badge = p.water_now ? 'rbadge-water' : 'rbadge-ok';
    const label = p.water_now ? `💧 Water (${p.deficit.toFixed(2)}" deficit)` : '✅ Good';
    return `<div class="report-plant-row">
      <div class="report-plant-name">${p.icon} ${p.name}</div>
      <span class="report-badge ${badge}">${label}</span>
      <div class="report-plant-tip">${p.tip || ''}</div>
    </div>`;
  }).join('');
  sections.push(`<div class="report-section"><h3 class="report-sh">🌱 Plant Status</h3>${plantRows}</div>`);

  // Fertilizer
  sections.push(`<div class="report-section">
    <h3 class="report-sh">🌾 Fertilizer</h3>
    <div class="report-row">
      <span class="report-badge ${fert.status === 'DUE' ? 'rbadge-warn' : 'rbadge-ok'}">${fert.status || 'UNKNOWN'}</span>
      <span style="font-size:13px;color:var(--text2)">${fert.message || ''}</span>
    </div>
    ${fert.next_window ? `<p class="report-detail">Next: ${fert.next_window.name} (${fert.next_window.date}) — ${fert.next_window.note || ''}</p>` : ''}
  </div>`);

  // Resources
  sections.push(`<div class="report-section">
    <h3 class="report-sh">📚 Resources</h3>
    <div class="report-links">
      <a href="https://www.nrcs.usda.gov/wps/portal/nrcs/main/national/water/manage/irrigation/" target="_blank" rel="noopener">USDA Irrigation Guide</a>
      <a href="https://www.nrcs.usda.gov/conservation-basics/natural-resource-concerns/soil/soil-health" target="_blank" rel="noopener">USDA Soil Health</a>
      <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo (weather &amp; soil data)</a>
      <a href="https://www.invasivespeciesinfo.gov/" target="_blank" rel="noopener">National Invasive Species Info</a>
      <a href="https://www.weather.gov/" target="_blank" rel="noopener">National Weather Service</a>
    </div>
  </div>`);

  $('report-content').innerHTML = sections.join('');
}

function renderFertilizerLog() {
  const wrap = $('fert-log-section');
  const tbody = $('fert-log-table') ? $('fert-log-table').querySelector('tbody') : null;
  if (!tbody) return;
  const sorted = [...fertilizerLog].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  if (wrap) wrap.style.display = sorted.length === 0 ? 'none' : '';
  tbody.innerHTML = sorted.length === 0
    ? '<tr><td colspan="5" class="empty-row">No fertilizer events logged yet.</td></tr>'
    : sorted.map(e => {
        const idx = fertilizerLog.indexOf(e);
        return `<tr>
          <td>${fmtDate(e.date)}</td>
          <td>${e.product || '—'}</td>
          <td>${e.rate || '—'}</td>
          <td>${e.note || '—'}</td>
          <td><button class="del-btn" data-log="fert" data-idx="${idx}">✕</button></td>
        </tr>`;
      }).join('');
}

// ══ DELETE (delegated) ════════════════════════════════════════════════════════

document.addEventListener('click', async e => {
  const btn = e.target.closest('.del-btn');
  if (!btn) return;
  if (!confirm('Delete this entry?')) return;
  const log = btn.dataset.log; const idx = parseInt(btn.dataset.idx);
  btn.disabled = true;
  try {
    if (log === 'water') {
      await api('/api/watering_log/' + idx, { method: 'DELETE' });
      wateringLog = await api('/api/watering_log');
      renderWaterLog();
    } else if (log === 'mow') {
      await api('/api/mowing_log/' + idx, { method: 'DELETE' });
      [mowingLog, gardenData] = await Promise.all([api('/api/mowing_log'), api('/api/garden')]);
      renderMowStatus(); renderMowStrip(); renderMowLog();
    } else if (log === 'fert') {
      await api('/api/fertilizer_log/' + idx, { method: 'DELETE' });
      fertilizerLog = await api('/api/fertilizer_log').catch(() => []);
      renderFertilizerLog();
    }
  } catch { btn.disabled = false; alert('Delete failed.'); }
});

// ══ SETTINGS & LOCATION ═══════════════════════════════════════════════════════

let appSettings = null;

async function loadSettings() {
  try {
    appSettings = await api('/api/settings');
    // Update header subtitle
    const sub = $('header-location-sub') || document.querySelector('.header-sub');
    if (sub) sub.textContent = (appSettings.city || 'Your Garden') + (appSettings.state ? ', ' + appSettings.state.slice(0,2).toUpperCase() : '') + ' · Zone ' + (appSettings.zone || '?');
    // Update soil panel
    const sl = $('soil-location-label');
    if (sl) sl.textContent = appSettings.city + (appSettings.state ? ', ' + appSettings.state.slice(0,2).toUpperCase() : '');
    const sc = $('soil-coords-badge');
    if (sc) sc.textContent = appSettings.lat.toFixed(4) + '°N ' + Math.abs(appSettings.lon).toFixed(4) + '°W · updated hourly';
    // First-run check: if settings is still default (no settings.json saved yet)
    if (appSettings._is_default) showModal('modal-setup');
  } catch(e) { /* ignore */ }
}

// ══ MOBILE DETECTION & BOTTOM NAV ═════════════════════════════════════════════

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
const isMobile = () => window.innerWidth <= 768 || isIOS;

function applyMobileLayout() {
  const mbn = $('mobile-bottom-nav');
  const ql  = $('quick-log-bar');
  const dtn = $('desktop-tab-nav');
  if (!mbn) return;
  if (isMobile()) {
    mbn.style.display = 'flex';
    if (ql) ql.style.display = 'flex';
    if (dtn) dtn.style.display = 'none';
  } else {
    mbn.style.display = 'none';
    if (ql) ql.style.display = 'none';
    if (dtn) dtn.style.display = 'flex';
  }
}
applyMobileLayout();
window.addEventListener('resize', applyMobileLayout);

// Mobile bottom nav tab switching
document.querySelectorAll('.mbn-btn').forEach(b =>
  b.addEventListener('click', () => {
    document.querySelectorAll('.mbn-btn').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.tab-section').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    // sync desktop tab
    const deskBtn = document.querySelector(`.tab-btn[data-tab="${b.dataset.tab}"]`);
    if (deskBtn) deskBtn.classList.add('active');
    $('tab-' + b.dataset.tab).classList.add('active');
    if (b.dataset.tab === 'report') loadReport();
  })
);

// Sync desktop tab clicks to mobile bottom nav
document.querySelectorAll('.tab-btn').forEach(b =>
  b.addEventListener('click', () => {
    document.querySelectorAll('.mbn-btn').forEach(x => x.classList.remove('active'));
    const mob = document.querySelector(`.mbn-btn[data-tab="${b.dataset.tab}"]`);
    if (mob) mob.classList.add('active');
  })
);

// ══ IOS BANNER ════════════════════════════════════════════════════════════════

if (isIOS && !window.navigator.standalone && !localStorage.getItem('ios-banner-dismissed')) {
  const banner = $('ios-banner');
  if (banner) {
    banner.style.display = 'flex';
    $('ios-banner-close').addEventListener('click', () => {
      banner.style.display = 'none';
      localStorage.setItem('ios-banner-dismissed', '1');
    });
  }
}

// ══ TOAST ══════════════════════════════════════════════════════════════════════

function showToast(msg, type = 'success') {
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.className = 'toast toast-' + type + ' toast-visible';
  clearTimeout(t._tid);
  t._tid = setTimeout(() => t.classList.remove('toast-visible'), 3000);
}

// ══ MODALS ════════════════════════════════════════════════════════════════════

function openModal(id) {
  const el = $(id);
  if (!el) return;
  el.classList.add('modal-open');
  document.body.style.overflow = 'hidden';
  // Set today's date on open
  const dateInputs = el.querySelectorAll('input[type=date]');
  dateInputs.forEach(d => { if (!d.value) d.value = today(); });
}
function closeModal(id) {
  const el = $(id);
  if (!el) return;
  el.classList.remove('modal-open');
  document.body.style.overflow = '';
}
function showModal(id) { openModal(id); }

// Close on backdrop click
document.querySelectorAll('.modal-backdrop').forEach(el =>
  el.addEventListener('click', e => { if (e.target === el) closeModal(el.id); })
);
// Close on ESC
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-backdrop.modal-open').forEach(el => closeModal(el.id));
  }
});

// ── Water modal submit ────────────────────────────────────────────────────────
$('modal-water-form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('.modal-save');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    await api('/api/watering_log', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        plant: $('mw-plant').value,
        date:  $('mw-date').value || today(),
        amount_in: parseFloat($('mw-amount').value) || null,
        note:  $('mw-note').value.trim(),
      }),
    });
    wateringLog = await api('/api/watering_log');
    renderWaterLog();
    closeModal('modal-water');
    $('mw-note').value = ''; $('mw-amount').value = '';
    showToast('💧 Watering logged!');
    // Refresh garden data so plant cards update
    gardenData = await api('/api/garden');
    renderPlantCards(gardenData.plants || []);
  } catch { showToast('Save failed', 'error'); }
  btn.disabled = false; btn.textContent = 'Log It';
});

// ── Mow modal submit ──────────────────────────────────────────────────────────
$('modal-mow-form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('.modal-save');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    await api('/api/mowing_log', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ date: $('mm-date').value || today(), note: $('mm-note').value.trim() }),
    });
    [mowingLog, gardenData] = await Promise.all([api('/api/mowing_log'), api('/api/garden')]);
    renderMowStatus(); renderMowStrip(); renderMowLog();
    renderPlantCards(gardenData.plants || []);
    closeModal('modal-mow');
    $('mm-note').value = '';
    showToast('🌿 Mow logged!');
  } catch { showToast('Save failed', 'error'); }
  btn.disabled = false; btn.textContent = 'Log It';
});

// ── Fertilizer modal submit ───────────────────────────────────────────────────
$('modal-fert-form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('.modal-save');
  btn.disabled = true; btn.textContent = 'Saving…';
  try {
    await api('/api/fertilizer_log', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        date:    $('mf-date').value || today(),
        product: $('mf-product').value.trim(),
        rate:    $('mf-rate').value.trim(),
        note:    $('mf-note').value.trim(),
      }),
    });
    fertilizerLog = await api('/api/fertilizer_log').catch(() => []);
    renderFertilizerLog();
    closeModal('modal-fert');
    $('mf-product').value = ''; $('mf-rate').value = ''; $('mf-note').value = '';
    showToast('🌱 Fertilizer logged!');
  } catch { showToast('Save failed', 'error'); }
  btn.disabled = false; btn.textContent = 'Log It';
});

// ── First-run setup modal ─────────────────────────────────────────────────────
const setupSkip = $('setup-skip');
if (setupSkip) setupSkip.addEventListener('click', () => {
  fetch('/api/settings/dismiss', { method: 'POST' });
  closeModal('modal-setup');
});

const setupGeoBtn = $('setup-geo-btn');
if (setupGeoBtn) setupGeoBtn.addEventListener('click', () => {
  if (!navigator.geolocation) { showToast('GPS not available', 'error'); return; }
  setupGeoBtn.textContent = '📡 Detecting…';
  navigator.geolocation.getCurrentPosition(async pos => {
    try {
      const r = await fetch('/api/settings', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      });
      const data = await r.json();
      if (data.ok) {
        appSettings = data.settings;
        const sub = $('header-location-sub') || document.querySelector('.header-sub');
        if (sub) sub.textContent = data.settings.city + ', ' + data.settings.state.slice(0,2).toUpperCase() + ' · Zone ' + data.settings.zone;
        closeModal('modal-setup');
        showToast('📍 Location saved — data refreshing…');
        // Reload all data with new location
        reportLoaded = false;  // force report refresh on next view
        gardenData = await api('/api/garden?force=1');
        renderToday();
      } else {
        showToast(data.error || 'Failed', 'error');
      }
    } catch(e) { showToast('Error: ' + e.message, 'error'); }
    setupGeoBtn.textContent = '📡 Use My Location';
  }, err => {
    setupGeoBtn.textContent = '📡 Use My Location';
    showToast('Location blocked — use ZIP code instead', 'error');
  });
});

// ── Add plant modal ───────────────────────────────────────────────────────────
const addPlantForm = $('modal-add-plant-form');
if (addPlantForm) addPlantForm.addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('.modal-save');
  btn.disabled = true; btn.textContent = 'Adding…';
  try {
    await api('/api/plants', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        name: $('ap-name').value.trim(),
        icon: $('ap-icon').value.trim() || '🌱',
        sci:  $('ap-sci').value.trim(),
        water_per_week_in: parseFloat($('ap-water').value) || 1.0,
      }),
    });
    userPlants = await api('/api/plants');
    populatePlantSelects();
    renderPlants();
    gardenData = await api('/api/garden');
    renderPlantCards(gardenData.plants || []);
    closeModal('modal-add-plant');
    $('ap-name').value = ''; $('ap-sci').value = ''; $('ap-icon').value = '🌱';
    showToast('🌱 Plant added!');
  } catch { showToast('Failed to add plant.', 'error'); }
  btn.disabled = false; btn.textContent = 'Add Plant';
});


// ══ AI PLANT IDENTIFIER ══════════════════════════════════════════════════════

const aiPhotoInput = $('ai-photo-input');
if (aiPhotoInput) {
  aiPhotoInput.addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    const label = $('ai-identify-label');
    const result = $('ai-result');
    const note   = $('ai-note');
    label.innerHTML = '<span class="loading-spinner"></span> Identifying…';
    result.style.display = 'none';
    const fd = new FormData();
    fd.append('photo', file);
    try {
      const resp = await fetch('/api/identify_plant', { method: 'POST', body: fd });
      const data = await resp.json();
      if (data.unconfigured) {
        result.innerHTML = '<div class="ai-unconfigured">🔑 AI identification requires an Anthropic API key — add ANTHROPIC_API_KEY to the garden .env file.</div>';
        result.style.display = '';
        if (note) note.textContent = 'Requires ANTHROPIC_API_KEY in .env';
      } else if (!data.ok) {
        result.innerHTML = `<div class="ai-error">⚠ ${data.error}</div>`;
        result.style.display = '';
      } else {
        const p = data.plant;
        const confCls = p.confidence === 'high' ? 'ai-conf-high' : p.confidence === 'medium' ? 'ai-conf-med' : 'ai-conf-low';
        const confLabel = p.confidence === 'high' ? '✓ High confidence' : p.confidence === 'medium' ? '~ Medium confidence' : '? Low confidence';
        result.innerHTML = `
          <div class="ai-id-result">
            <div class="ai-plant-name">${p.common_name || 'Unknown plant'} ${p.is_invasive ? '⚠️' : '✅'}</div>
            <div class="ai-plant-sci">${p.scientific_name || ''}</div>
            <span class="ai-confidence ${confCls}">${confLabel}</span>
            ${p.is_invasive && p.invasive_note ? `<div class="ai-invasive-warn">⚠️ Invasive — ${p.invasive_note}</div>` : ''}
            <div class="ai-care-tips">${(p.care_tips || []).map(t => `<div class="ai-tip">• ${t}</div>`).join('')}</div>
            ${p.seasonal_tip ? `<div class="ai-seasonal">🗓 Now: ${p.seasonal_tip}</div>` : ''}
          </div>`;
        result.style.display = '';
      }
    } catch(err) {
      result.innerHTML = `<div class="ai-error">Error: ${err.message}</div>`;
      result.style.display = '';
    }
    label.textContent = '🌿 Identify Another Plant';
    e.target.value = '';
  });
}

// ══ PLANT EDIT (water requirement inline) ════════════════════════════════════

async function editPlantWater(key, currentVal) {
  const plant = userPlants.find(p => p.key === key);
  const name = plant ? plant.name : key;
  const val = prompt(`Weekly water need for "${name}" (inches):\nCurrent: ${currentVal}"`, currentVal);
  if (val === null) return;
  const num = parseFloat(val);
  if (isNaN(num) || num <= 0 || num > 5) { showToast('Enter a number 0.1–5.0"', 'error'); return; }
  try {
    await api('/api/plants/' + key, {
      method: 'PATCH', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ water_per_week_in: num }),
    });
    userPlants = await api('/api/plants');
    gardenData = await api('/api/garden');
    renderPlants();
    renderPlantCards(gardenData.plants || []);
    showToast('💧 Water need updated.');
  } catch { showToast('Update failed.', 'error'); }
}

// ══ INIT ══════════════════════════════════════════════════════════════════════

const btnReportRefresh = $('btn-report-refresh');
if (btnReportRefresh) btnReportRefresh.addEventListener('click', () => {
  reportLoaded = false;
  loadReport(true);
});

loadSettings();
loadAll();
