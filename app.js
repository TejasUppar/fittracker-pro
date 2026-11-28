'use strict';
/* ============================================================
   Muscle Tracker — app.js
   Precision Muscle Gain & Fat Loss Engine
   ============================================================ */

const KEY = 'fittracker_v3';
let state = {
  units: 'metric',   // 'metric' (kg/cm) | 'imperial' (lbs/in)
  profile: null,
  targets: null,
  foodLog: {},       // { 'YYYY-MM-DD': [...] }
  workoutLog: {},    // { 'YYYY-MM-DD': [...] }
  waterLog: {},      // { 'YYYY-MM-DD': liters }
  weightLog: [],     // [{ date, weight }] (always stored in kg)
  measurements: [],  // [{ date, chest, waist, ... }]
};

function save() { localStorage.setItem(KEY, JSON.stringify(state)); }
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      state = { ...state, ...parsed };
      if (!state.waterLog) state.waterLog = {};
      if (!state.units) state.units = 'metric';
    }
  } catch (e) {
    console.error('Failed to load state', e);
  }
}

const today = () => new Date().toISOString().slice(0, 10);

// ─── Toast Notifications ─────────────────────────────────────
function showToast(msg, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'all .2s ease';
    setTimeout(() => el.remove(), 220);
  }, 2800);
}

// ─── Unit Helpers (Worldwide Metric / Imperial) ──────────────
const KG_TO_LBS = 2.20462;
const CM_TO_IN  = 0.393701;

function dispWeight(kg) {
  if (kg == null || isNaN(kg)) return '–';
  return state.units === 'imperial'
    ? +(kg * KG_TO_LBS).toFixed(1)
    : +(+kg).toFixed(1);
}
function toKg(val) {
  return state.units === 'imperial' ? +(val / KG_TO_LBS).toFixed(2) : +val;
}
function weightUnit() { return state.units === 'imperial' ? 'lbs' : 'kg'; }

function dispHeight(cm) {
  if (cm == null || isNaN(cm)) return '–';
  return state.units === 'imperial'
    ? +(cm * CM_TO_IN).toFixed(1)
    : +(+cm).toFixed(1);
}
function toCm(val) {
  return state.units === 'imperial' ? +(val / CM_TO_IN).toFixed(1) : +val;
}
function heightUnit() { return state.units === 'imperial' ? 'in' : 'cm'; }

function setUnits(unit) {
  state.units = unit;
  save();
  applyUnitLabels();
  restoreProfileInputs();
  renderTargets();
  renderBodyAnalysis();
  renderWorkoutLog();
  refreshDashboard();
  refreshProgress();
  showToast(`Switched to ${unit === 'imperial' ? 'Imperial (lbs / in)' : 'Metric (kg / cm)'}`, 'info');
}

function applyUnitLabels() {
  const isImp = state.units === 'imperial';
  document.getElementById('unit-metric')?.classList.toggle('active', !isImp);
  document.getElementById('unit-imperial')?.classList.toggle('active', isImp);

  const wU = weightUnit();
  const hU = heightUnit();
  const tag = document.getElementById('profile-unit-tag');
  if (tag) tag.textContent = isImp ? 'Imperial (lbs/in)' : 'Metric (kg/cm)';

  setLabelText('lbl-weight', `Weight (${wU})`);
  setLabelText('lbl-height', `Height (${hU})`);
  setLabelText('lbl-target-weight', `Target Weight (${wU})`);
  setLabelText('lbl-w-weight', `Weight (${wU})`);

  const pw = document.getElementById('prog-weight');
  if (pw) pw.placeholder = `Today's weight (${wU})`;
}

function setLabelText(labelId, text) {
  const lbl = document.getElementById(labelId);
  if (!lbl) return;
  const input = lbl.querySelector('input');
  lbl.childNodes[0].textContent = text + '\n            ';
  if (input && labelId === 'lbl-weight') input.placeholder = state.units === 'imperial' ? 'e.g. 165' : 'e.g. 75';
  if (input && labelId === 'lbl-height') input.placeholder = state.units === 'imperial' ? 'e.g. 70' : 'e.g. 178';
}

// ─── Common Food Database ────────────────────────────────────
const FOOD_DB = [
  { name: 'Chicken Breast (100g)', cal: 165, prot: 31, carb: 0, fat: 3.6, fiber: 0, sugar: 0, sodium: 74 },
  { name: 'Egg (1 whole)', cal: 78, prot: 6, carb: 0.6, fat: 5, fiber: 0, sugar: 0.6, sodium: 62 },
  { name: 'Egg Whites (100g)', cal: 52, prot: 11, carb: 0.7, fat: 0.2, fiber: 0, sugar: 0.7, sodium: 166 },
  { name: 'Brown Rice (100g cooked)', cal: 111, prot: 2.6, carb: 23, fat: 0.9, fiber: 1.8, sugar: 0.4, sodium: 5 },
  { name: 'White Rice (100g cooked)', cal: 130, prot: 2.7, carb: 28, fat: 0.3, fiber: 0.4, sugar: 0, sodium: 1 },
  { name: 'Oats (100g dry)', cal: 389, prot: 17, carb: 66, fat: 7, fiber: 11, sugar: 1, sodium: 2 },
  { name: 'Banana (medium)', cal: 89, prot: 1.1, carb: 23, fat: 0.3, fiber: 2.6, sugar: 12, sodium: 1 },
  { name: 'Apple (medium)', cal: 95, prot: 0.5, carb: 25, fat: 0.3, fiber: 4.4, sugar: 19, sodium: 2 },
  { name: 'Greek Yogurt (100g)', cal: 59, prot: 10, carb: 3.6, fat: 0.4, fiber: 0, sugar: 3.2, sodium: 36 },
  { name: 'Almonds (30g)', cal: 174, prot: 6, carb: 6, fat: 15, fiber: 3.5, sugar: 1.4, sodium: 1 },
  { name: 'Peanut Butter (2 tbsp)', cal: 190, prot: 8, carb: 6, fat: 16, fiber: 2, sugar: 3, sodium: 136 },
  { name: 'Milk (250ml)', cal: 122, prot: 8, carb: 12, fat: 5, fiber: 0, sugar: 12, sodium: 115 },
  { name: 'Whey Protein (30g)', cal: 120, prot: 24, carb: 3, fat: 2, fiber: 0, sugar: 2, sodium: 80 },
  { name: 'Salmon (100g)', cal: 208, prot: 20, carb: 0, fat: 13, fiber: 0, sugar: 0, sodium: 59 },
  { name: 'Broccoli (100g)', cal: 34, prot: 2.8, carb: 7, fat: 0.4, fiber: 2.6, sugar: 1.7, sodium: 33 },
  { name: 'Sweet Potato (100g)', cal: 86, prot: 1.6, carb: 20, fat: 0.1, fiber: 3, sugar: 4.2, sodium: 55 },
  { name: 'Pasta (100g dry)', cal: 371, prot: 13, carb: 75, fat: 1.5, fiber: 2.5, sugar: 2.5, sodium: 6 },
  { name: 'Beef (100g lean)', cal: 215, prot: 26, carb: 0, fat: 12, fiber: 0, sugar: 0, sodium: 72 },
  { name: 'Tuna (100g canned)', cal: 109, prot: 25, carb: 0, fat: 1, fiber: 0, sugar: 0, sodium: 300 },
  { name: 'Cottage Cheese / Paneer (100g)', cal: 98, prot: 11, carb: 3.4, fat: 4.3, fiber: 0, sugar: 2.7, sodium: 364 },
  { name: 'Avocado (half)', cal: 120, prot: 1.5, carb: 6, fat: 11, fiber: 5, sugar: 0.4, sodium: 5 },
  { name: 'Lentils (100g cooked)', cal: 116, prot: 9, carb: 20, fat: 0.4, fiber: 8, sugar: 1.8, sodium: 2 },
  { name: 'Mixed Nuts (30g)', cal: 185, prot: 5, carb: 7, fat: 16, fiber: 2, sugar: 2, sodium: 90 },
  { name: 'Orange (medium)', cal: 62, prot: 1.2, carb: 15, fat: 0.2, fiber: 3, sugar: 12, sodium: 0 },
  { name: 'Spinach (100g)', cal: 23, prot: 2.9, carb: 3.6, fat: 0.4, fiber: 2.2, sugar: 0.4, sodium: 79 },
  { name: 'Tofu (100g)', cal: 76, prot: 8, carb: 1.9, fat: 4.8, fiber: 0.3, sugar: 0.5, sodium: 7 },
];

// ─── Exercise Database ───────────────────────────────────────
const EXERCISE_DB = [
  'Bench Press','Incline Bench Press','Cable Fly','Push-Up','Dips',
  'Pull-Up','Deadlift','Barbell Row','Lat Pulldown','Seated Row',
  'Overhead Press','Lateral Raise','Face Pull','Arnold Press',
  'Bicep Curl','Hammer Curl','Tricep Extension','Skull Crusher',
  'Squat','Leg Press','Romanian Deadlift','Leg Curl','Leg Extension',
  'Calf Raise','Lunge','Hip Thrust','Plank','Crunches','Russian Twist',
  'Leg Raise','Mountain Climber','Running','Cycling','Jump Rope',
  'Burpees','Box Jump','Kettlebell Swing','Battle Ropes',
];

const TEMPLATES = {
  'Push Day':  ['Bench Press','Overhead Press','Incline Bench Press','Lateral Raise','Tricep Extension','Push-Up'],
  'Pull Day':  ['Pull-Up','Barbell Row','Lat Pulldown','Seated Row','Bicep Curl','Face Pull'],
  'Leg Day':   ['Squat','Leg Press','Romanian Deadlift','Leg Curl','Calf Raise','Hip Thrust'],
  'Full Body': ['Deadlift','Bench Press','Squat','Pull-Up','Overhead Press','Plank'],
  'Cardio':    ['Running','Cycling','Jump Rope','Burpees'],
  'Core':      ['Plank','Crunches','Russian Twist','Leg Raise','Mountain Climber'],
};

// ─── Charts ─────────────────────────────────────────────────
let charts = {};

function mkChart(id, type, data, opts) {
  const ctx = document.getElementById(id);
  if (!ctx) return;
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart(ctx, { type, data, options: opts || {} });
}

const CHART_DEFAULTS = {
  responsive: true,
  plugins: { legend: { labels: { color: '#94a3b8', font: { family: 'Plus Jakarta Sans', size: 11 } } } },
  scales: {
    x: { ticks: { color: '#64748b' }, grid: { color: 'rgba(255,255,255,.04)' } },
    y: { ticks: { color: '#64748b' }, grid: { color: 'rgba(255,255,255,.04)' } },
  },
};

// ─── BMR / TDEE Calculations ─────────────────────────────────
function calcBMR(profile) {
  const { weight, height, age, gender } = profile;
  if (gender === 'male')
    return 10 * weight + 6.25 * height - 5 * age + 5;
  return 10 * weight + 6.25 * height - 5 * age - 161;
}

function calcTDEE(profile) {
  return Math.round(calcBMR(profile) * parseFloat(profile.activity));
}

function calcTargets(profile) {
  const tdee = calcTDEE(profile);
  const { goal, weight } = profile;

  let calories;
  if (goal === 'cut')       calories = Math.max(1200, Math.round(tdee - 400));
  else if (goal === 'bulk') calories = Math.round(tdee + 350);
  else                      calories = Math.round(tdee);

  const proteinMultiplier = goal === 'bulk' ? 2.2 : (goal === 'cut' ? 2.4 : 2.0);
  const protein = Math.round(weight * proteinMultiplier);

  const fatCals = calories * (goal === 'cut' ? 0.25 : 0.28);
  const fat     = Math.round(fatCals / 9);

  const remaining = Math.max(0, calories - (protein * 4) - (fat * 9));
  const carbs     = Math.round(remaining / 4);

  const fiber  = goal === 'bulk' ? 38 : 28;
  const sugar  = Math.round(calories * 0.1 / 4);
  const sodium = 2300;
  const water  = +(weight * 0.035).toFixed(1);

  return { calories, protein, carbs, fat, fiber, sugar, sodium, water, tdee, bmr: Math.round(calcBMR(profile)) };
}

function calcBMI(weight, height) {
  const h = height / 100;
  return +(weight / (h * h)).toFixed(1);
}

function bmiCategory(bmi) {
  if (bmi < 18.5) return ['Underweight', 'badge-under'];
  if (bmi < 25)   return ['Normal', 'badge-normal'];
  if (bmi < 30)   return ['Overweight', 'badge-over'];
  return ['Obese', 'badge-over'];
}

function idealWeight(height, gender) {
  const h_in = (height - 152.4) / 2.54;
  if (gender === 'male') return +(50 + 2.3 * h_in).toFixed(1);
  return +(45.5 + 2.3 * h_in).toFixed(1);
}

function bodyFatEstimate(bmi, age, gender) {
  const sex = gender === 'male' ? 1 : 0;
  return +Math.max(4, (1.2 * bmi) + (0.23 * age) - (10.8 * sex) - 5.4).toFixed(1);
}

// ─── Navigation ──────────────────────────────────────────────
function navigate(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const targetPage = document.getElementById('page-' + page);
  if (!targetPage) return;
  targetPage.classList.add('active');

  document.querySelectorAll('.nav-item').forEach(a => {
    a.classList.toggle('active', a.dataset.page === page);
  });
  document.querySelectorAll('.bottom-nav-item').forEach(b => {
    b.classList.toggle('active', b.dataset.page === page);
  });

  document.getElementById('page-title').textContent = {
    dashboard: 'Dashboard',
    profile:   'Profile & Goals',
    nutrition: 'Nutrition',
    workout:   'Workouts',
    progress:  'Progress',
  }[page] || 'Dashboard';

  if (page === 'dashboard') refreshDashboard();
  if (page === 'nutrition') renderFoodLog();
  if (page === 'workout')   renderWorkoutLog();
  if (page === 'progress')  refreshProgress();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ─── Profile Form ────────────────────────────────────────────
document.getElementById('profile-form').addEventListener('submit', e => {
  e.preventDefault();
  const rawWeight = +document.getElementById('p-weight').value;
  const rawHeight = +document.getElementById('p-height').value;
  const rawTarget = +document.getElementById('p-target-weight').value;

  const profile = {
    name:         document.getElementById('p-name').value.trim() || 'Athlete',
    age:          +document.getElementById('p-age').value,
    gender:       document.getElementById('p-gender').value,
    weight:       toKg(rawWeight),
    height:       toCm(rawHeight),
    activity:     document.getElementById('p-activity').value,
    goal:         document.getElementById('p-goal').value,
    targetWeight: rawTarget ? toKg(rawTarget) : 0,
    weeks:        +document.getElementById('p-weeks').value || 0,
  };

  if (!profile.age || !profile.weight || !profile.height) {
    showToast('Please enter Age, Weight, and Height.', 'error');
    return;
  }

  state.profile = profile;
  state.targets = calcTargets(profile);

  // Seed initial weight log if empty for today
  if (!state.weightLog.some(w => w.date === today())) {
    state.weightLog.push({ date: today(), weight: profile.weight });
    state.weightLog.sort((a, b) => a.date.localeCompare(b.date));
  }

  save();
  renderTargets();
  renderBodyAnalysis();
  updateGreeting();
  refreshDashboard();
  showToast('Targets calculated & saved!', 'success');
});

function restoreProfileInputs() {
  if (!state.profile) return;
  const p = state.profile;
  document.getElementById('p-name').value          = p.name;
  document.getElementById('p-age').value           = p.age;
  document.getElementById('p-gender').value        = p.gender;
  document.getElementById('p-weight').value        = dispWeight(p.weight);
  document.getElementById('p-height').value        = dispHeight(p.height);
  document.getElementById('p-activity').value      = p.activity;
  document.getElementById('p-goal').value          = p.goal;
  document.getElementById('p-target-weight').value = p.targetWeight ? dispWeight(p.targetWeight) : '';
  document.getElementById('p-weeks').value         = p.weeks || '';
}

function renderTargets() {
  const t = state.targets;
  const p = state.profile;
  if (!t || !p) return;

  const goalLabel = { cut: '🔥 Fat Loss (Cut)', bulk: '💪 Muscle Gain (Bulk)', maintain: '⚖️ Recomp / Maintain' }[p.goal];
  const wU = weightUnit();
  const diffKg = Math.abs(p.weight - p.targetWeight);

  document.getElementById('targets-output').innerHTML = `
    <p style="font-size:.82rem;color:var(--text2);margin-bottom:.85rem">
      Goal: <strong style="color:var(--accent)">${goalLabel}</strong>
      &nbsp;·&nbsp; TDEE: <strong class="num">${t.tdee}</strong> kcal
      &nbsp;·&nbsp; BMR: <strong class="num">${t.bmr}</strong> kcal
    </p>
    <div class="targets-grid">
      ${tItem('🔥 Calories',     t.calories, 'kcal/day', 'var(--cal-color)')}
      ${tItem('🥩 Protein',      t.protein,  'g/day',    'var(--prot-color)')}
      ${tItem('🌾 Carbs',        t.carbs,    'g/day',    'var(--carb-color)')}
      ${tItem('🫒 Fats',         t.fat,      'g/day',    'var(--fat-color)')}
      ${tItem('🌿 Fiber',        t.fiber,    'g/day',    'var(--green)')}
      ${tItem('🍬 Sugar (max)',  t.sugar,    'g/day',    'var(--yellow)')}
      ${tItem('🧂 Sodium (max)', t.sodium,   'mg/day',   'var(--orange)')}
      ${tItem('💧 Water',        t.water,    'L/day',    'var(--water-color)')}
    </div>
    ${p.targetWeight && p.weeks ? `
    <div style="margin-top:.85rem;background:var(--bg3);border:1px solid var(--border);border-radius:10px;padding:.75rem 1rem;font-size:.82rem;color:var(--text2)">
      📅 Target: <strong style="color:var(--text)">${dispWeight(p.targetWeight)} ${wU}</strong> in <strong>${p.weeks} weeks</strong>
      (${p.goal === 'cut' ? 'lose' : 'gain'} <strong>${dispWeight(diffKg)} ${wU}</strong> · ~<strong>${dispWeight(diffKg / p.weeks)} ${wU}/wk</strong>)
    </div>` : ''}
  `;
}

function tItem(label, value, unit, color) {
  return `<div class="target-item" style="border-left-color:${color}">
    <div class="t-label">${label}</div>
    <div class="t-value">${value}</div>
    <div class="t-unit">${unit}</div>
  </div>`;
}

function renderBodyAnalysis() {
  const p = state.profile;
  if (!p) return;
  const bmi = calcBMI(p.weight, p.height);
  const [cat, badge] = bmiCategory(bmi);
  const iw  = idealWeight(p.height, p.gender);
  const bf  = bodyFatEstimate(bmi, p.age, p.gender);
  const lbm = +(p.weight * (1 - bf / 100)).toFixed(1);
  const wU  = weightUnit();

  document.getElementById('body-analysis').innerHTML = `
    <div class="metrics-grid">
      ${mItem('BMI', bmi, `<span class="metric-badge ${badge}">${cat}</span>`)}
      ${mItem('Ideal Weight', `${dispWeight(iw)} ${wU}`, '')}
      ${mItem('Est. Body Fat', `${bf}%`, '')}
      ${mItem('Est. Lean Mass', `${dispWeight(lbm)} ${wU}`, '')}
    </div>
  `;
}

function mItem(label, val, extra) {
  return `<div class="metric-item">
    <div class="metric-label">${label}</div>
    <div class="metric-value">${val}</div>
    ${extra}
  </div>`;
}

// ─── Water Tracker ───────────────────────────────────────────
function addWater(delta) {
  const d = today();
  const cur = state.waterLog[d] || 0;
  state.waterLog[d] = +Math.max(0, cur + delta).toFixed(2);
  save();
  refreshDashboard();
  showToast(`Hydration: ${state.waterLog[d].toFixed(2)}L logged`, 'info');
}

// ─── Dashboard ────────────────────────────────────────────────
function refreshDashboard() {
  const t      = state.targets;
  const p      = state.profile;
  const log    = state.foodLog[today()] || [];
  const wlog   = state.workoutLog[today()] || [];
  const water  = state.waterLog[today()] || 0;
  const totals = sumFood(log);

  const banner = document.getElementById('setup-banner');
  if (banner) banner.style.display = p ? 'none' : 'flex';

  if (t && p) {
    setDashCard('cal',   totals.cal,  t.calories, '');
    setDashCard('prot',  totals.prot, t.protein,  'g');
    setDashCard('carb',  totals.carb, t.carbs,    'g');
    setDashCard('fat',   totals.fat,  t.fat,      'g');
    setDashCard('water', water,       t.water,    'L');

    const bmi = calcBMI(p.weight, p.height);
    const [cat, badge] = bmiCategory(bmi);
    document.getElementById('metrics-grid').innerHTML = `
      ${mItem('Weight', `${dispWeight(p.weight)} ${weightUnit()}`, '')}
      ${mItem('Height', `${dispHeight(p.height)} ${heightUnit()}`, '')}
      ${mItem('BMI', bmi, `<span class="metric-badge ${badge}">${cat}</span>`)}
      ${mItem('Goal', { cut:'Fat Loss', bulk:'Muscle Gain', maintain:'Recomp' }[p.goal], '')}
    `;

    renderRingChart(totals, t);
  } else {
    document.getElementById('dash-cal').textContent   = totals.cal;
    document.getElementById('dash-prot').textContent  = totals.prot + 'g';
    document.getElementById('dash-carb').textContent  = totals.carb + 'g';
    document.getElementById('dash-fat').textContent   = totals.fat + 'g';
    document.getElementById('dash-water').textContent = water.toFixed(1) + 'L';
  }

  if (wlog.length) {
    const calBurned = wlog.reduce((s, w) => s + (w.calories || 0), 0);
    const totalMin  = wlog.reduce((s, w) => s + (w.duration || 0), 0);
    document.getElementById('dash-workout-summary').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:.6rem">
        <span style="font-size:1.25rem;font-weight:700;color:var(--accent2)" class="num">🔥 ${calBurned} kcal</span>
        <span style="font-size:.78rem;color:var(--text2)">${wlog.length} exercises · ${totalMin} min</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:.35rem">
        ${wlog.slice(0, 4).map(w => `
          <div style="display:flex;justify-content:space-between;font-size:.8rem;background:var(--bg3);padding:.4rem .65rem;border-radius:8px">
            <span>${w.name}</span>
            <span style="color:var(--text2)" class="num">${w.sets ? `${w.sets}×${w.reps}` : `${w.duration}m`}</span>
          </div>`).join('')}
        ${wlog.length > 4 ? `<span style="font-size:.75rem;color:var(--text3)">+${wlog.length - 4} more exercises</span>` : ''}
      </div>
    `;
  } else {
    document.getElementById('dash-workout-summary').innerHTML = `<p class="empty-state">No workout logged today.</p>`;
  }

  renderTrendChart();
}

function setDashCard(key, val, target, unit) {
  const pct = target ? Math.min(100, Math.round((val / target) * 100)) : 0;
  const rem = +(target - val).toFixed(key === 'water' ? 1 : 0);
  const displayVal = key === 'water' ? (+val).toFixed(1) + unit : val + unit;

  document.getElementById('dash-' + key).textContent = displayVal;
  document.getElementById('bar-' + key).style.width = pct + '%';
  document.getElementById('dash-' + key + '-rem').textContent =
    rem >= 0 ? `${rem}${unit} left of ${target}${unit}` : `${Math.abs(rem)}${unit} over target`;
}

function renderRingChart(totals, targets) {
  const pCal = totals.prot * 4;
  const cCal = totals.carb * 4;
  const fCal = totals.fat  * 9;
  const consumed = pCal + cCal + fCal;
  const rem  = Math.max(0, targets.calories - consumed);
  const pct  = targets.calories ? Math.round((totals.cal / targets.calories) * 100) : 0;

  const pctEl = document.getElementById('ring-pct');
  if (pctEl) pctEl.textContent = `${pct}% of goal`;

  mkChart('ringChart', 'doughnut', {
    labels: ['Protein', 'Carbs', 'Fats', 'Remaining'],
    datasets: [{
      data: [pCal, cCal, fCal, rem || (consumed === 0 ? 1 : 0)],
      backgroundColor: ['#7c6fff', '#fbbf24', '#fb923c', 'rgba(255,255,255,.06)'],
      borderWidth: 0,
      hoverOffset: 4,
    }],
  }, {
    cutout: '72%',
    plugins: {
      legend: { display: false },
      tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${Math.round(ctx.parsed)} kcal` } },
    },
  });

  const colors = ['#7c6fff', '#fbbf24', '#fb923c', 'rgba(255,255,255,.15)'];
  const labels = ['Protein', 'Carbs', 'Fats', 'Remaining'];
  document.getElementById('ring-legend').innerHTML = labels.map((l, i) =>
    `<span><span class="dot" style="background:${colors[i]}"></span>${l}</span>`
  ).join('');
}

function renderTrendChart() {
  const days = last7Days();
  const labels = days.map(d => d.slice(5));
  const calData  = days.map(d => sumFood(state.foodLog[d] || []).cal);
  const protData = days.map(d => sumFood(state.foodLog[d] || []).prot);

  mkChart('trendChart', 'line', {
    labels,
    datasets: [
      { label: 'Calories (kcal)', data: calData, borderColor: '#ff5c8d', backgroundColor: 'rgba(255,92,141,.1)', tension: .38, fill: true, yAxisID: 'y' },
      { label: 'Protein (g)',     data: protData, borderColor: '#7c6fff', backgroundColor: 'rgba(124,111,255,.1)', tension: .38, fill: true, yAxisID: 'y1' },
    ],
  }, {
    ...CHART_DEFAULTS,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x:  { ticks: { color: '#64748b' }, grid: { color: 'rgba(255,255,255,.04)' } },
      y:  { type: 'linear', position: 'left',  ticks: { color: '#ff5c8d' }, grid: { color: 'rgba(255,255,255,.04)' } },
      y1: { type: 'linear', position: 'right', ticks: { color: '#7c6fff' }, grid: { drawOnChartArea: false } },
    },
  });
}

// ─── Food Logging ────────────────────────────────────────────
function setupFoodDatalist() {
  const dl = document.getElementById('food-suggestions');
  FOOD_DB.forEach(f => {
    const opt = document.createElement('option');
    opt.value = f.name;
    dl.appendChild(opt);
  });
}

function setupQuickFoods() {
  const qf = document.getElementById('quick-foods');
  ['Chicken Breast (100g)','Egg (1 whole)','Oats (100g dry)','Banana (medium)','Whey Protein (30g)','Brown Rice (100g cooked)','Greek Yogurt (100g)','Almonds (30g)']
    .forEach(name => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qf-btn';
      btn.textContent = '+ ' + name.split('(')[0].trim();
      btn.onclick = () => fillFoodForm(name);
      qf.appendChild(btn);
    });
}

function fillFoodForm(name) {
  const food = FOOD_DB.find(f => f.name === name);
  if (!food) return;
  document.getElementById('f-name').value   = food.name;
  document.getElementById('f-cal').value    = food.cal;
  document.getElementById('f-prot').value   = food.prot;
  document.getElementById('f-carb').value   = food.carb;
  document.getElementById('f-fat').value    = food.fat;
  document.getElementById('f-fiber').value  = food.fiber;
  document.getElementById('f-sugar').value  = food.sugar;
  document.getElementById('f-sodium').value = food.sodium;
}

document.getElementById('f-name').addEventListener('input', function() {
  const food = FOOD_DB.find(f => f.name === this.value);
  if (food) fillFoodForm(food.name);
});

document.getElementById('food-form').addEventListener('submit', e => {
  e.preventDefault();
  const qty = +document.getElementById('f-qty').value || 1;
  const entry = {
    id:     Date.now(),
    name:   document.getElementById('f-name').value.trim(),
    meal:   document.getElementById('f-meal').value,
    cal:    Math.round((+document.getElementById('f-cal').value || 0) * qty),
    prot:   +(((+document.getElementById('f-prot').value || 0) * qty).toFixed(1)),
    carb:   +(((+document.getElementById('f-carb').value || 0) * qty).toFixed(1)),
    fat:    +(((+document.getElementById('f-fat').value  || 0) * qty).toFixed(1)),
    fiber:  +(((+document.getElementById('f-fiber').value|| 0) * qty).toFixed(1)),
    sugar:  +(((+document.getElementById('f-sugar').value|| 0) * qty).toFixed(1)),
    sodium: Math.round((+document.getElementById('f-sodium').value || 0) * qty),
    qty,
  };
  if (!entry.name || !entry.cal) {
    showToast('Please enter food name and calories.', 'error');
    return;
  }
  const d = today();
  if (!state.foodLog[d]) state.foodLog[d] = [];
  state.foodLog[d].push(entry);
  save();
  renderFoodLog();
  document.getElementById('food-form').reset();
  document.getElementById('f-qty').value = 1;
  showToast(`Added ${entry.name} (${entry.cal} kcal)`, 'success');
});

function renderFoodLog() {
  const log = state.foodLog[today()] || [];
  const t   = state.targets;
  const totals = sumFood(log);

  const countTag = document.getElementById('food-count-tag');
  if (countTag) countTag.textContent = `${log.length} item${log.length === 1 ? '' : 's'}`;

  if (t) {
    document.getElementById('macro-bars').innerHTML = [
      { label: '🔥 Calories', val: totals.cal,  target: t.calories, unit: 'kcal', color: 'var(--cal-color)' },
      { label: '🥩 Protein',  val: totals.prot, target: t.protein,  unit: 'g',    color: 'var(--prot-color)' },
      { label: '🌾 Carbs',    val: totals.carb, target: t.carbs,    unit: 'g',    color: 'var(--carb-color)' },
      { label: '🫒 Fats',     val: totals.fat,  target: t.fat,      unit: 'g',    color: 'var(--fat-color)' },
    ].map(m => {
      const pct = m.target ? Math.min(100, Math.round((m.val / m.target) * 100)) : 0;
      return `<div class="prog-bar-row">
        <div class="prog-bar-label">
          <span>${m.label}</span>
          <span class="num">${m.val} / ${m.target} ${m.unit}</span>
        </div>
        <div class="prog-bar-track">
          <div class="prog-bar-fill" style="width:${pct}%;background:${m.color}"></div>
        </div>
      </div>`;
    }).join('');
  } else {
    document.getElementById('macro-bars').innerHTML = '';
  }

  const listEl = document.getElementById('food-log-list');
  if (!log.length) {
    listEl.innerHTML = '<p class="empty-state">No food logged yet today.</p>';
    document.getElementById('log-totals').innerHTML = '';
    return;
  }

  const meals = {};
  log.forEach(item => {
    if (!meals[item.meal]) meals[item.meal] = [];
    meals[item.meal].push(item);
  });

  listEl.innerHTML = Object.entries(meals).map(([meal, items]) => `
    <div style="margin-bottom:.9rem">
      <div style="font-size:.76rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--accent);margin-bottom:.4rem">${meal}</div>
      ${items.map(item => `
        <div class="food-log-item">
          <div>
            <div class="fl-name">${item.name}${item.qty !== 1 ? ` ×${item.qty}` : ''}</div>
            <div class="fl-macros num">${item.prot}g P · ${item.carb}g C · ${item.fat}g F</div>
          </div>
          <div style="display:flex;align-items:center;gap:.65rem">
            <span style="font-weight:700;color:var(--cal-color)" class="num">${item.cal} kcal</span>
            <button type="button" class="btn-danger" onclick="removeFood(${item.id})">✕</button>
          </div>
        </div>`).join('')}
    </div>`).join('');

  document.getElementById('log-totals').innerHTML = `
    <div class="total-item"><strong style="color:var(--cal-color)">${totals.cal}</strong> kcal</div>
    <div class="total-item"><strong style="color:var(--prot-color)">${totals.prot}g</strong> protein</div>
    <div class="total-item"><strong style="color:var(--carb-color)">${totals.carb}g</strong> carbs</div>
    <div class="total-item"><strong style="color:var(--fat-color)">${totals.fat}g</strong> fat</div>
    <div class="total-item"><strong style="color:var(--green)">${totals.fiber}g</strong> fiber</div>
    <div class="total-item"><strong style="color:var(--orange)">${totals.sodium}mg</strong> sodium</div>
  `;
}

function removeFood(id) {
  const d = today();
  state.foodLog[d] = (state.foodLog[d] || []).filter(f => f.id !== id);
  save();
  renderFoodLog();
  showToast('Food item removed', 'info');
}

function sumFood(log) {
  return log.reduce((acc, f) => ({
    cal:    acc.cal   + (f.cal   || 0),
    prot:   +(acc.prot  + (f.prot  || 0)).toFixed(1),
    carb:   +(acc.carb  + (f.carb  || 0)).toFixed(1),
    fat:    +(acc.fat   + (f.fat   || 0)).toFixed(1),
    fiber:  +(acc.fiber + (f.fiber || 0)).toFixed(1),
    sodium: acc.sodium + (f.sodium || 0),
  }), { cal: 0, prot: 0, carb: 0, fat: 0, fiber: 0, sodium: 0 });
}

// ─── Workout Logging ──────────────────────────────────────────
function setupExerciseDatalist() {
  const dl = document.getElementById('exercise-list');
  EXERCISE_DB.forEach(name => {
    const opt = document.createElement('option');
    opt.value = name;
    dl.appendChild(opt);
  });
}

function setupWorkoutTemplates() {
  const wrap = document.getElementById('workout-templates');
  Object.keys(TEMPLATES).forEach(name => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'template-btn';
    btn.textContent = '+ ' + name;
    btn.onclick = () => loadTemplate(name);
    wrap.appendChild(btn);
  });
}

function loadTemplate(name) {
  const exercises = TEMPLATES[name];
  const d = today();
  if (!state.workoutLog[d]) state.workoutLog[d] = [];
  exercises.forEach(ex => {
    state.workoutLog[d].push({
      id: Date.now() + Math.random(),
      name: ex,
      cat: getCat(ex),
      sets: 3, reps: 10, weight: 0,
      duration: 8, calories: estimateCalBurned(ex, 8),
      notes: `${name} split`,
    });
  });
  save();
  renderWorkoutLog();
  showToast(`Loaded ${name} (${exercises.length} exercises)`, 'success');
}

function getCat(ex) {
  const map = {
    Chest: ['Bench','Press','Fly','Push','Dip'],
    Back: ['Pull','Row','Lat','Deadlift','Seated'],
    Shoulders: ['Overhead','Lateral','Face','Arnold'],
    Arms: ['Curl','Tricep','Skull','Hammer'],
    Legs: ['Squat','Leg','Romanian','Calf','Lunge','Hip'],
    Core: ['Plank','Crunch','Russian','Raise','Mountain'],
    Cardio: ['Run','Cycling','Jump','Burpees','Box','Kettlebell','Battle'],
  };
  for (const [cat, kw] of Object.entries(map)) {
    if (kw.some(k => ex.includes(k))) return cat;
  }
  return 'Full Body';
}

function estimateCalBurned(name, minutes) {
  const MET = {
    Running: 9.8, Cycling: 7.5, 'Jump Rope': 10, Burpees: 8,
    'Battle Ropes': 9, Plank: 3, default: 5.5,
  };
  const met = MET[name] || MET.default;
  const w   = state.profile ? state.profile.weight : 70;
  return Math.round((met * 3.5 * w / 200) * minutes);
}

document.getElementById('workout-form').addEventListener('submit', e => {
  e.preventDefault();
  const name     = document.getElementById('w-name').value.trim();
  const duration = +document.getElementById('w-duration').value || 10;
  const rawW     = +document.getElementById('w-weight').value || 0;
  if (!name) {
    showToast('Please enter an exercise name.', 'error');
    return;
  }
  const entry = {
    id:       Date.now(),
    name,
    cat:      document.getElementById('w-cat').value,
    sets:     +document.getElementById('w-sets').value || 0,
    reps:     +document.getElementById('w-reps').value || 0,
    weight:   rawW ? toKg(rawW) : 0,
    duration,
    calories: +document.getElementById('w-calories').value || estimateCalBurned(name, duration),
    notes:    document.getElementById('w-notes').value.trim(),
  };
  const d = today();
  if (!state.workoutLog[d]) state.workoutLog[d] = [];
  state.workoutLog[d].push(entry);
  save();
  renderWorkoutLog();
  document.getElementById('workout-form').reset();
  showToast(`Logged ${entry.name}`, 'success');
});

function renderWorkoutLog() {
  const log    = state.workoutLog[today()] || [];
  const listEl = document.getElementById('workout-log-list');
  const countTag = document.getElementById('workout-count-tag');
  if (countTag) countTag.textContent = `${log.length} exercise${log.length === 1 ? '' : 's'}`;

  if (!log.length) {
    listEl.innerHTML = '<p class="empty-state">No exercises logged today.</p>';
    document.getElementById('workout-summary').innerHTML = '';
    return;
  }
  const wU = weightUnit();
  listEl.innerHTML = log.map(w => `
    <div class="workout-log-item">
      <div>
        <div class="wl-name">${w.name} <span class="wl-cat">${w.cat}</span></div>
        <div class="wl-details num">
          ${w.sets ? `${w.sets}×${w.reps}` : ''}${w.weight ? ` @ ${dispWeight(w.weight)}${wU}` : ''} · ${w.duration} min · 🔥 ${w.calories} kcal
        </div>
        ${w.notes ? `<div style="font-size:.74rem;color:var(--text3);margin-top:2px">${w.notes}</div>` : ''}
      </div>
      <button type="button" class="btn-danger" onclick="removeWorkout(${w.id})">✕</button>
    </div>`).join('');

  const totalCal  = log.reduce((s, w) => s + w.calories, 0);
  const totalTime = log.reduce((s, w) => s + w.duration, 0);
  const totalVol  = log.reduce((s, w) => s + ((w.sets || 0) * (w.reps || 0) * (w.weight || 0)), 0);

  document.getElementById('workout-summary').innerHTML = `
    <div class="total-item"><strong style="color:var(--accent2)">🔥 ${totalCal}</strong> kcal burned</div>
    <div class="total-item"><strong style="color:var(--blue)">⏱ ${totalTime}</strong> min total</div>
    <div class="total-item"><strong style="color:var(--green)">${dispWeight(totalVol)} ${wU}</strong> volume</div>
  `;
}

function removeWorkout(id) {
  const d = today();
  state.workoutLog[d] = (state.workoutLog[d] || []).filter(w => w.id !== id);
  save();
  renderWorkoutLog();
  showToast('Exercise removed', 'info');
}

// ─── Progress ────────────────────────────────────────────────
function logWeight() {
  const rawW = +document.getElementById('prog-weight').value;
  const d = document.getElementById('prog-date').value || today();
  if (!rawW) {
    showToast('Enter a weight value.', 'error');
    return;
  }
  const wKg = toKg(rawW);
  const existing = state.weightLog.findIndex(e => e.date === d);
  if (existing >= 0) state.weightLog[existing].weight = wKg;
  else state.weightLog.push({ date: d, weight: wKg });
  state.weightLog.sort((a, b) => a.date.localeCompare(b.date));

  if (d === today() && state.profile) {
    state.profile.weight = wKg;
    state.targets = calcTargets(state.profile);
    restoreProfileInputs();
    renderTargets();
    renderBodyAnalysis();
  }

  save();
  document.getElementById('prog-weight').value = '';
  refreshProgress();
  showToast(`Saved weight: ${rawW} ${weightUnit()}`, 'success');
}

function saveMeasurements() {
  const entry = {
    date:  today(),
    chest: +document.getElementById('m-chest').value  || null,
    waist: +document.getElementById('m-waist').value  || null,
    hips:  +document.getElementById('m-hips').value   || null,
    bicep: +document.getElementById('m-bicep').value  || null,
    thigh: +document.getElementById('m-thigh').value  || null,
    bf:    +document.getElementById('m-bf').value     || null,
  };
  const existing = state.measurements.findIndex(e => e.date === today());
  if (existing >= 0) state.measurements[existing] = entry;
  else state.measurements.unshift(entry);
  save();
  renderMeasurements();
  showToast('Measurements saved!', 'success');
}

function refreshProgress() {
  renderWeightChart();
  renderCalChart();
  renderMacroHistChart();
  renderMeasurements();
  const pd = document.getElementById('prog-date');
  if (pd && !pd.value) pd.value = today();
}

function renderWeightChart() {
  const logs = state.weightLog.slice(-30);
  const goal = state.profile?.targetWeight;
  const wU   = weightUnit();
  mkChart('weightChart', 'line', {
    labels: logs.map(l => l.date.slice(5)),
    datasets: [
      { label: `Weight (${wU})`, data: logs.map(l => dispWeight(l.weight)), borderColor: '#7c6fff', backgroundColor: 'rgba(124,111,255,.14)', tension: .38, fill: true },
      ...(goal ? [{ label: `Goal (${wU})`, data: logs.map(() => dispWeight(goal)), borderColor: '#22e38f', borderDash: [5, 5], pointRadius: 0 }] : []),
    ],
  }, { ...CHART_DEFAULTS });
}

function renderCalChart() {
  const days = last14Days();
  mkChart('calChart', 'bar', {
    labels: days.map(d => d.slice(5)),
    datasets: [{
      label: 'Calories (kcal)',
      data: days.map(d => sumFood(state.foodLog[d] || []).cal),
      backgroundColor: 'rgba(255,92,141,.65)',
      borderColor: '#ff5c8d',
      borderWidth: 1,
      borderRadius: 6,
    }],
  }, { ...CHART_DEFAULTS });
}

function renderMacroHistChart() {
  const days = last14Days();
  mkChart('macroHistChart', 'bar', {
    labels: days.map(d => d.slice(5)),
    datasets: [
      { label: 'Protein (g)', data: days.map(d => sumFood(state.foodLog[d] || []).prot), backgroundColor: 'rgba(124,111,255,.78)', borderRadius: 4 },
      { label: 'Carbs (g)',   data: days.map(d => sumFood(state.foodLog[d] || []).carb), backgroundColor: 'rgba(251,191,36,.78)',  borderRadius: 4 },
      { label: 'Fats (g)',    data: days.map(d => sumFood(state.foodLog[d] || []).fat),  backgroundColor: 'rgba(251,146,60,.78)',  borderRadius: 4 },
    ],
  }, {
    ...CHART_DEFAULTS,
    scales: {
      x: { ...CHART_DEFAULTS.scales.x, stacked: true },
      y: { ...CHART_DEFAULTS.scales.y, stacked: true },
    },
  });
}

function renderMeasurements() {
  const el = document.getElementById('measurement-history');
  if (!state.measurements.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<h4 style="font-size:.8rem;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.55rem;color:var(--text2)">Recent Measurements</h4>` +
    state.measurements.slice(0, 5).map(m => `
      <div class="meas-entry">
        <span class="meas-date">${m.date}</span>
        ${m.chest ? `<span>Chest: <strong>${m.chest}</strong>cm</span>` : ''}
        ${m.waist ? `<span>Waist: <strong>${m.waist}</strong>cm</span>` : ''}
        ${m.hips  ? `<span>Hips: <strong>${m.hips}</strong>cm</span>`   : ''}
        ${m.bicep ? `<span>Bicep: <strong>${m.bicep}</strong>cm</span>` : ''}
        ${m.thigh ? `<span>Thigh: <strong>${m.thigh}</strong>cm</span>` : ''}
        ${m.bf    ? `<span>BF: <strong>${m.bf}%</strong></span>`         : ''}
      </div>`).join('');
}

// ─── Cross-Device Backup & Sync ──────────────────────────────
function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `muscletracker-backup-${today()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Backup downloaded!', 'success');
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const imported = JSON.parse(e.target.result);
      if (!imported || typeof imported !== 'object') throw new Error('Invalid');
      state = { ...state, ...imported };
      save();
      applyUnitLabels();
      restoreProfileInputs();
      renderTargets();
      renderBodyAnalysis();
      renderFoodLog();
      renderWorkoutLog();
      refreshDashboard();
      updateGreeting();
      showToast('Backup restored across device!', 'success');
    } catch {
      showToast('Invalid backup file.', 'error');
    }
  };
  reader.readAsText(file);
}

// ─── Helpers ─────────────────────────────────────────────────
function last7Days()  { return nDaysAgo(7); }
function last14Days() { return nDaysAgo(14); }
function nDaysAgo(n) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (n - 1 - i));
    return d.toISOString().slice(0, 10);
  });
}

function updateGreeting() {
  const hr = new Date().getHours();
  const greetWord = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const name = state.profile?.name || 'Athlete';
  document.getElementById('greeting').textContent = `${greetWord}, ${name}`;
}

// ─── Init ────────────────────────────────────────────────────
function init() {
  load();
  applyUnitLabels();

  const now = new Date();
  document.getElementById('today-date').textContent =
    now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  document.getElementById('prog-date').value = today();
  updateGreeting();

  document.querySelectorAll('.nav-item').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      navigate(a.dataset.page);
    });
  });

  setupFoodDatalist();
  setupQuickFoods();
  setupExerciseDatalist();
  setupWorkoutTemplates();

  if (state.profile) {
    restoreProfileInputs();
    renderTargets();
    renderBodyAnalysis();
  }

  renderFoodLog();
  renderWorkoutLog();
  refreshDashboard();
}

window.navigate         = navigate;
window.setUnits         = setUnits;
window.addWater         = addWater;
window.logWeight        = logWeight;
window.saveMeasurements = saveMeasurements;
window.removeFood       = removeFood;
window.removeWorkout    = removeWorkout;
window.exportData       = exportData;
window.importData       = importData;

document.addEventListener('DOMContentLoaded', init);
