'use strict';
/* ============================================================
   Muscle Tracker — app.js
   Precision Muscle Gain & Fat Loss Engine
   ============================================================ */

const KEY = 'fittracker_v3';
let currentUser = null;
let fbAuth = null;
let fbDb = null;
let phoneConfirmation = null;
let recaptchaVerifier = null;

function storageKey() {
  return currentUser ? `${KEY}_${currentUser.uid}` : KEY;
}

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

function save() {
  localStorage.setItem(storageKey(), JSON.stringify(state));
  if (fbDb && currentUser) {
    fbDb.collection('users').doc(currentUser.uid).set(state, { merge: true }).catch(() => {});
  }
}
function load() {
  try {
    const raw = localStorage.getItem(storageKey());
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

  updateAiModeUI();
  document.getElementById('ai-food-prompt')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); aiParseFoodPrompt(); }
  });
  document.getElementById('ai-workout-prompt')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); aiParseWorkoutPrompt(); }
  });

  renderFoodLog();
  renderWorkoutLog();
  refreshDashboard();
}

// ─── AI Engine (Gemini Cloud + Built-in Smart Offline AI) ────
function saveGeminiKey() {
  const key = (document.getElementById('gemini-key-input')?.value || '').trim();
  state.geminiKey = key || '';
  save();
  updateAiModeUI();
  showToast(key ? 'Gemini Cloud AI enabled!' : 'Switched to Built-in Smart AI', 'success');
}

function updateAiModeUI() {
  const tag = document.getElementById('ai-mode-tag');
  const inp = document.getElementById('gemini-key-input');
  if (inp && state.geminiKey) inp.value = state.geminiKey;
  if (tag) {
    tag.textContent = state.geminiKey ? 'Gemini Cloud Active' : 'Built-in Smart AI';
    tag.style.color = state.geminiKey ? 'var(--green)' : '';
  }
}

async function callGeminiJSON(promptText) {
  if (!state.geminiKey) return null;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(state.geminiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!txt) throw new Error('Empty AI response');
  return JSON.parse(txt);
}

function setBtnLoading(id, loading, defaultText) {
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.disabled = loading;
  btn.textContent = loading ? '✨ Generating with AI...' : defaultText;
}

// ── 1. AI Full-Day Meal Plan ──
const AI_MEAL_POOLS = {
  balanced: [
    { name: 'Oats, Whey Protein & Banana Bowl', meal: 'Breakfast', cal: 460, prot: 34, carb: 62, fat: 8, fiber: 7, sugar: 14, sodium: 140 },
    { name: 'Grilled Chicken Breast & Brown Rice', meal: 'Lunch', cal: 540, prot: 46, carb: 58, fat: 11, fiber: 5, sugar: 2, sodium: 320 },
    { name: 'Greek Yogurt & Roasted Almonds', meal: 'Snack', cal: 280, prot: 18, carb: 14, fat: 16, fiber: 4, sugar: 6, sodium: 65 },
    { name: 'Salmon, Sweet Potato & Steamed Broccoli', meal: 'Dinner', cal: 560, prot: 38, carb: 48, fat: 22, fiber: 7, sugar: 6, sodium: 280 },
    { name: 'Boiled Eggs (3) & Whole-Grain Toast', meal: 'Post-Workout', cal: 360, prot: 24, carb: 28, fat: 16, fiber: 4, sugar: 3, sodium: 290 },
  ],
  indian: [
    { name: 'Moong Dal Chilla (3) & Mint Curd', meal: 'Breakfast', cal: 430, prot: 24, carb: 56, fat: 11, fiber: 9, sugar: 4, sodium: 340 },
    { name: 'Tandoori Chicken / Paneer Tikka & 2 Phulkas', meal: 'Lunch', cal: 560, prot: 42, carb: 54, fat: 17, fiber: 7, sugar: 3, sodium: 420 },
    { name: 'Roasted Makhana, Whey Shake & Almonds', meal: 'Snack', cal: 290, prot: 26, carb: 22, fat: 10, fiber: 3, sugar: 3, sodium: 120 },
    { name: 'Egg Bhurji / Soya Chunks Curry & Jeera Rice', meal: 'Dinner', cal: 520, prot: 36, carb: 58, fat: 14, fiber: 6, sugar: 3, sodium: 380 },
    { name: 'Sprouts Chaat & Buttermilk', meal: 'Post-Workout', cal: 260, prot: 18, carb: 36, fat: 4, fiber: 8, sugar: 5, sodium: 210 },
  ],
  vegetarian: [
    { name: 'Greek Yogurt Parfait with Oats & Chia', meal: 'Breakfast', cal: 440, prot: 28, carb: 54, fat: 12, fiber: 9, sugar: 12, sodium: 110 },
    { name: 'Paneer Bhurji, Lentil Dal & Brown Rice', meal: 'Lunch', cal: 580, prot: 34, carb: 64, fat: 19, fiber: 10, sugar: 4, sodium: 360 },
    { name: 'Soya Chunks Stir-Fry & Peanut Butter Apple', meal: 'Snack', cal: 330, prot: 28, carb: 28, fat: 11, fiber: 6, sugar: 14, sodium: 150 },
    { name: 'Tofu & Quinoa Stir-Fry with Broccoli', meal: 'Dinner', cal: 490, prot: 32, carb: 52, fat: 16, fiber: 8, sugar: 5, sodium: 310 },
    { name: 'Cottage Cheese Bowl & Mixed Nuts', meal: 'Post-Workout', cal: 320, prot: 24, carb: 12, fat: 19, fiber: 3, sugar: 4, sodium: 280 },
  ],
  eggetarian: [
    { name: '4 Boiled Eggs (2 Whole + 2 Whites) & Oats with Milk', meal: 'Breakfast', cal: 470, prot: 32, carb: 48, fat: 16, fiber: 6, sugar: 8, sodium: 240 },
    { name: 'Paneer & Moong Dal Curry with 2 Whole Wheat Rotis', meal: 'Lunch', cal: 560, prot: 34, carb: 62, fat: 18, fiber: 10, sugar: 4, sodium: 360 },
    { name: 'Greek Yogurt / Curd, Roasted Chana & Almonds', meal: 'Snack', cal: 290, prot: 20, carb: 22, fat: 14, fiber: 5, sugar: 5, sodium: 90 },
    { name: '3-Egg Bhurji, Soya Chunks & Brown Rice', meal: 'Dinner', cal: 550, prot: 40, carb: 52, fat: 19, fiber: 7, sugar: 3, sodium: 340 },
    { name: '4 Egg Whites Omelette & Whole-Grain Toast', meal: 'Post-Workout', cal: 270, prot: 26, carb: 26, fat: 5, fiber: 4, sugar: 3, sodium: 280 },
  ],
  keto: [
    { name: '3-Egg Omelette with Spinach & Avocado', meal: 'Breakfast', cal: 460, prot: 24, carb: 7, fat: 37, fiber: 5, sugar: 2, sodium: 340 },
    { name: 'Grilled Chicken Thighs & Caesar Salad', meal: 'Lunch', cal: 540, prot: 42, carb: 6, fat: 38, fiber: 3, sugar: 2, sodium: 450 },
    { name: 'Almonds, Walnuts & Whey Isolate Shake', meal: 'Snack', cal: 320, prot: 28, carb: 5, fat: 21, fiber: 3, sugar: 1, sodium: 95 },
    { name: 'Pan-Seared Salmon & Buttered Asparagus', meal: 'Dinner', cal: 560, prot: 38, carb: 6, fat: 42, fiber: 4, sugar: 2, sodium: 310 },
    { name: 'Cottage Cheese & Chia Seeds', meal: 'Post-Workout', cal: 280, prot: 22, carb: 6, fat: 18, fiber: 4, sugar: 2, sodium: 260 },
  ],
  vegan: [
    { name: 'Soy Protein Oats with Banana & Flaxseed', meal: 'Breakfast', cal: 450, prot: 28, carb: 64, fat: 9, fiber: 10, sugar: 13, sodium: 130 },
    { name: 'Crispy Tofu, Chickpeas & Quinoa Bowl', meal: 'Lunch', cal: 550, prot: 32, carb: 68, fat: 16, fiber: 12, sugar: 4, sodium: 290 },
    { name: 'Pea Protein Shake & Roasted Almonds', meal: 'Snack', cal: 300, prot: 26, carb: 14, fat: 15, fiber: 4, sugar: 2, sodium: 150 },
    { name: 'Red Lentil Dal, Spinach & Sweet Potato', meal: 'Dinner', cal: 510, prot: 28, carb: 76, fat: 9, fiber: 14, sugar: 7, sodium: 240 },
    { name: 'Edamame & Peanut Butter Rice Cakes', meal: 'Post-Workout', cal: 320, prot: 20, carb: 32, fat: 12, fiber: 6, sugar: 3, sodium: 180 },
  ],
};

async function aiGenerateMealPlan() {
  const style = document.getElementById('ai-diet-style')?.value || 'balanced';
  const count = +(document.getElementById('ai-meal-count')?.value || 4);
  const t = state.targets || { calories: 2200, protein: 160, carbs: 220, fat: 70 };
  const goal = state.profile?.goal || 'maintain';

  setBtnLoading('btn-ai-meal-plan', true, '✨ AI Generate Full-Day Meals');

  try {
    let generated = null;
    if (state.geminiKey) {
      const styleDesc = style === 'eggetarian'
        ? 'eggetarian (vegetarian + eggs only, strictly NO meat/fish and NO whey protein powder)'
        : style === 'vegetarian'
          ? 'vegetarian (strictly NO meat/fish/eggs and NO whey protein powder)'
          : style;
      const prompt = `Create a ${count}-meal daily ${styleDesc} diet plan for ${goal} goal targeting ${t.calories} kcal, ${t.protein}g protein, ${t.carbs}g carbs, ${t.fat}g fat. Return ONLY a JSON array of objects with keys: name, meal (Breakfast/Lunch/Dinner/Snack/Post-Workout), cal, prot, carb, fat, fiber, sugar, sodium.`;
      const cloud = await callGeminiJSON(prompt);
      if (Array.isArray(cloud) && cloud.length) generated = cloud;
    }

    if (!generated) {
      const pool = (AI_MEAL_POOLS[style] || AI_MEAL_POOLS.balanced).slice(0, count);
      const baseCal = pool.reduce((s, m) => s + m.cal, 0) || 1;
      const scale = Math.min(1.65, Math.max(0.65, t.calories / baseCal));

      generated = pool.map(m => ({
        name:   m.name,
        meal:   m.meal,
        cal:    Math.round(m.cal * scale),
        prot:   +(m.prot * scale).toFixed(1),
        carb:   +(m.carb * scale).toFixed(1),
        fat:    +(m.fat * scale).toFixed(1),
        fiber:  +(m.fiber * scale).toFixed(1),
        sugar:  +(m.sugar * scale).toFixed(1),
        sodium: Math.round(m.sodium * scale),
      }));
    }

    const d = today();
    if (!state.foodLog[d]) state.foodLog[d] = [];
    generated.forEach((item, idx) => {
      state.foodLog[d].push({
        id: Date.now() + idx + Math.random(),
        name: item.name,
        meal: item.meal || 'Snack',
        cal: Math.round(+item.cal || 0),
        prot: +(+item.prot || 0).toFixed(1),
        carb: +(+item.carb || 0).toFixed(1),
        fat: +(+item.fat || 0).toFixed(1),
        fiber: +(+item.fiber || 0).toFixed(1),
        sugar: +(+item.sugar || 0).toFixed(1),
        sodium: Math.round(+item.sodium || 0),
        qty: 1,
      });
    });

    save();
    renderFoodLog();
    refreshDashboard();
    showToast(`AI logged ${generated.length} balanced meals for today!`, 'success');
  } catch (err) {
    console.error(err);
    showToast('AI generation failed — check key or try again.', 'error');
  } finally {
    setBtnLoading('btn-ai-meal-plan', false, '✨ AI Generate Full-Day Meals');
  }
}

// ── 2. AI Natural Language Food Parser ──
const NLP_FOOD_DICT = [
  { keys: ['chicken breast','chicken'], name: 'Chicken Breast (100g)', unitG: 100, cal: 165, prot: 31, carb: 0, fat: 3.6, fiber: 0, sugar: 0, sodium: 74 },
  { keys: ['boiled egg','boiled eggs','eggs','egg'], name: 'Whole Egg', unitG: 50, cal: 78, prot: 6.3, carb: 0.6, fat: 5.3, fiber: 0, sugar: 0.6, sodium: 62 },
  { keys: ['egg white','egg whites'], name: 'Egg Whites (100g)', unitG: 100, cal: 52, prot: 11, carb: 0.7, fat: 0.2, fiber: 0, sugar: 0.7, sodium: 166 },
  { keys: ['paneer','cottage cheese'], name: 'Paneer / Cottage Cheese (100g)', unitG: 100, cal: 265, prot: 18, carb: 3.4, fat: 20, fiber: 0, sugar: 2.5, sodium: 35 },
  { keys: ['brown rice'], name: 'Brown Rice (100g cooked)', unitG: 100, cal: 111, prot: 2.6, carb: 23, fat: 0.9, fiber: 1.8, sugar: 0.4, sodium: 5 },
  { keys: ['rice','white rice'], name: 'Cooked Rice (150g)', unitG: 150, cal: 195, prot: 4, carb: 42, fat: 0.5, fiber: 0.6, sugar: 0, sodium: 2 },
  { keys: ['roti','chapati','phulka','rotis'], name: 'Whole Wheat Roti', unitG: 40, cal: 104, prot: 3.4, carb: 20, fat: 1.2, fiber: 2.7, sugar: 0.4, sodium: 120 },
  { keys: ['dal','lentil','lentils'], name: 'Cooked Lentils / Dal (150g)', unitG: 150, cal: 174, prot: 13.5, carb: 30, fat: 0.6, fiber: 12, sugar: 2.7, sodium: 180 },
  { keys: ['oats','oatmeal'], name: 'Oats (50g dry)', unitG: 50, cal: 195, prot: 8.5, carb: 33, fat: 3.5, fiber: 5.5, sugar: 0.5, sodium: 1 },
  { keys: ['whey','protein shake','scoop'], name: 'Whey Protein (1 scoop)', unitG: 30, cal: 120, prot: 24, carb: 3, fat: 2, fiber: 0, sugar: 1.5, sodium: 80 },
  { keys: ['banana','bananas'], name: 'Banana', unitG: 118, cal: 105, prot: 1.3, carb: 27, fat: 0.4, fiber: 3.1, sugar: 14, sodium: 1 },
  { keys: ['apple','apples'], name: 'Apple', unitG: 182, cal: 95, prot: 0.5, carb: 25, fat: 0.3, fiber: 4.4, sugar: 19, sodium: 2 },
  { keys: ['milk'], name: 'Milk (250ml)', unitG: 250, cal: 122, prot: 8, carb: 12, fat: 5, fiber: 0, sugar: 12, sodium: 115 },
  { keys: ['yogurt','curd','dahi'], name: 'Greek Yogurt / Curd (150g)', unitG: 150, cal: 90, prot: 15, carb: 5.4, fat: 0.6, fiber: 0, sugar: 4.8, sodium: 54 },
  { keys: ['salmon','fish'], name: 'Salmon (100g)', unitG: 100, cal: 208, prot: 20, carb: 0, fat: 13, fiber: 0, sugar: 0, sodium: 59 },
  { keys: ['tuna'], name: 'Tuna (100g)', unitG: 100, cal: 109, prot: 25, carb: 0, fat: 1, fiber: 0, sugar: 0, sodium: 300 },
  { keys: ['beef','steak'], name: 'Lean Beef (100g)', unitG: 100, cal: 215, prot: 26, carb: 0, fat: 12, fiber: 0, sugar: 0, sodium: 72 },
  { keys: ['tofu'], name: 'Tofu (100g)', unitG: 100, cal: 76, prot: 8, carb: 1.9, fat: 4.8, fiber: 0.3, sugar: 0.5, sodium: 7 },
  { keys: ['peanut butter'], name: 'Peanut Butter (2 tbsp)', unitG: 32, cal: 190, prot: 8, carb: 6, fat: 16, fiber: 2, sugar: 3, sodium: 136 },
  { keys: ['almonds','nuts'], name: 'Almonds (30g)', unitG: 30, cal: 174, prot: 6, carb: 6, fat: 15, fiber: 3.5, sugar: 1.4, sodium: 1 },
  { keys: ['bread','toast'], name: 'Whole Grain Bread (1 slice)', unitG: 35, cal: 85, prot: 4, carb: 15, fat: 1.2, fiber: 2.5, sugar: 1.5, sodium: 140 },
  { keys: ['sweet potato'], name: 'Sweet Potato (150g)', unitG: 150, cal: 129, prot: 2.4, carb: 30, fat: 0.2, fiber: 4.5, sugar: 6.3, sodium: 82 },
  { keys: ['broccoli'], name: 'Broccoli (100g)', unitG: 100, cal: 34, prot: 2.8, carb: 7, fat: 0.4, fiber: 2.6, sugar: 1.7, sodium: 33 },
  { keys: ['avocado'], name: 'Avocado (half)', unitG: 75, cal: 120, prot: 1.5, carb: 6, fat: 11, fiber: 5, sugar: 0.4, sodium: 5 },
];

function inferMealSlot() {
  const hr = new Date().getHours();
  if (hr < 11) return 'Breakfast';
  if (hr < 16) return 'Lunch';
  if (hr < 19) return 'Snack';
  return 'Dinner';
}

async function aiParseFoodPrompt() {
  const input = document.getElementById('ai-food-prompt');
  const text = (input?.value || '').trim();
  if (!text) {
    showToast('Describe what you ate first (e.g. "3 eggs and 150g chicken")', 'error');
    return;
  }

  setBtnLoading('btn-ai-food-parse', true, '✨ AI Log');
  const defaultMeal = inferMealSlot();

  try {
    let items = null;
    if (state.geminiKey) {
      const prompt = `Parse this food description into nutrition entries: "${text}". Default meal slot: "${defaultMeal}". Return ONLY a JSON array of objects with keys: name, meal, cal, prot, carb, fat, fiber, sugar, sodium.`;
      const cloud = await callGeminiJSON(prompt);
      if (Array.isArray(cloud) && cloud.length) items = cloud;
    }

    if (!items) {
      const segments = text.toLowerCase().split(/,|and|\+|&/).map(s => s.trim()).filter(Boolean);
      items = [];
      for (const seg of segments) {
        const match = NLP_FOOD_DICT.find(f => f.keys.some(k => seg.includes(k)));
        if (match) {
          const gramMatch = seg.match(/(\d+(?:\.\d+)?)\s*(g|gm|grams|ml)\b/);
          const countMatch = seg.match(/\b(\d+(?:\.\d+)?)\b/);
          let mult = 1;
          if (gramMatch) mult = parseFloat(gramMatch[1]) / match.unitG;
          else if (countMatch) mult = Math.min(20, parseFloat(countMatch[1]));

          items.push({
            name: gramMatch ? `${match.name.split('(')[0].trim()} (${gramMatch[1]}${gramMatch[2]})` : (mult !== 1 ? `${match.name} ×${mult}` : match.name),
            meal: defaultMeal,
            cal: Math.round(match.cal * mult),
            prot: +(match.prot * mult).toFixed(1),
            carb: +(match.carb * mult).toFixed(1),
            fat: +(match.fat * mult).toFixed(1),
            fiber: +(match.fiber * mult).toFixed(1),
            sugar: +(match.sugar * mult).toFixed(1),
            sodium: Math.round(match.sodium * mult),
          });
        }
      }
      if (!items.length) {
        // Fallback smart estimate if unknown food phrase
        items.push({ name: text, meal: defaultMeal, cal: 320, prot: 18, carb: 34, fat: 11, fiber: 3, sugar: 4, sodium: 220 });
      }
    }

    const d = today();
    if (!state.foodLog[d]) state.foodLog[d] = [];
    items.forEach((it, idx) => {
      state.foodLog[d].push({
        id: Date.now() + idx + Math.random(),
        name: it.name,
        meal: it.meal || defaultMeal,
        cal: Math.round(+it.cal || 0),
        prot: +(+it.prot || 0).toFixed(1),
        carb: +(+it.carb || 0).toFixed(1),
        fat: +(+it.fat || 0).toFixed(1),
        fiber: +(+it.fiber || 0).toFixed(1),
        sugar: +(+it.sugar || 0).toFixed(1),
        sodium: Math.round(+it.sodium || 0),
        qty: 1,
      });
    });

    save();
    input.value = '';
    renderFoodLog();
    refreshDashboard();
    showToast(`AI logged ${items.length} food item${items.length > 1 ? 's' : ''}!`, 'success');
  } catch (err) {
    console.error(err);
    showToast('Could not parse food — try simpler phrasing.', 'error');
  } finally {
    setBtnLoading('btn-ai-food-parse', false, '✨ AI Log');
  }
}

function clearTodayFood() {
  state.foodLog[today()] = [];
  save();
  renderFoodLog();
  refreshDashboard();
  showToast("Cleared today's food log", 'info');
}

// ── 3. AI Workout Generator ──
const AI_WORKOUT_SPLITS = {
  push: [
    { name: 'Barbell Bench Press', cat: 'Chest', bwMult: 0.8, sets: 4, reps: 8, dur: 12 },
    { name: 'Incline Dumbbell Press', cat: 'Chest', bwMult: 0.5, sets: 3, reps: 10, dur: 10 },
    { name: 'Overhead Press', cat: 'Shoulders', bwMult: 0.5, sets: 4, reps: 8, dur: 10 },
    { name: 'Lateral Raise', cat: 'Shoulders', bwMult: 0.14, sets: 3, reps: 15, dur: 8 },
    { name: 'Tricep Pushdown / Extension', cat: 'Arms', bwMult: 0.35, sets: 3, reps: 12, dur: 8 },
  ],
  pull: [
    { name: 'Pull-Ups / Lat Pulldown', cat: 'Back', bwMult: 0.75, sets: 4, reps: 10, dur: 12 },
    { name: 'Barbell Bent-Over Row', cat: 'Back', bwMult: 0.75, sets: 4, reps: 8, dur: 12 },
    { name: 'Seated Cable Row', cat: 'Back', bwMult: 0.65, sets: 3, reps: 12, dur: 9 },
    { name: 'Face Pull', cat: 'Shoulders', bwMult: 0.25, sets: 3, reps: 15, dur: 7 },
    { name: 'Dumbbell Bicep Curl', cat: 'Arms', bwMult: 0.22, sets: 3, reps: 12, dur: 8 },
  ],
  legs: [
    { name: 'Barbell Back Squat', cat: 'Legs', bwMult: 1.05, sets: 4, reps: 8, dur: 14 },
    { name: 'Romanian Deadlift', cat: 'Legs', bwMult: 0.9, sets: 4, reps: 10, dur: 12 },
    { name: 'Leg Press', cat: 'Legs', bwMult: 1.6, sets: 3, reps: 12, dur: 10 },
    { name: 'Seated Leg Curl', cat: 'Legs', bwMult: 0.55, sets: 3, reps: 12, dur: 8 },
    { name: 'Standing Calf Raise', cat: 'Legs', bwMult: 0.7, sets: 4, reps: 15, dur: 7 },
  ],
  full: [
    { name: 'Barbell Squat', cat: 'Legs', bwMult: 0.95, sets: 4, reps: 8, dur: 12 },
    { name: 'Bench Press', cat: 'Chest', bwMult: 0.75, sets: 4, reps: 8, dur: 12 },
    { name: 'Barbell Row', cat: 'Back', bwMult: 0.7, sets: 3, reps: 10, dur: 10 },
    { name: 'Overhead Press', cat: 'Shoulders', bwMult: 0.45, sets: 3, reps: 10, dur: 9 },
    { name: 'Plank', cat: 'Core', bwMult: 0, sets: 3, reps: 60, dur: 6 },
  ],
  hiit: [
    { name: 'Treadmill / Outdoor Sprint Intervals', cat: 'Cardio', bwMult: 0, sets: 1, reps: 1, dur: 18 },
    { name: 'Burpees', cat: 'Cardio', bwMult: 0, sets: 4, reps: 15, dur: 8 },
    { name: 'Kettlebell Swing', cat: 'Full Body', bwMult: 0.25, sets: 4, reps: 20, dur: 8 },
    { name: 'Jump Rope', cat: 'Cardio', bwMult: 0, sets: 4, reps: 60, dur: 8 },
    { name: 'Mountain Climbers', cat: 'Core', bwMult: 0, sets: 3, reps: 30, dur: 6 },
  ],
  core: [
    { name: 'Hanging Leg Raise', cat: 'Core', bwMult: 0, sets: 4, reps: 12, dur: 8 },
    { name: 'Cable Crunches', cat: 'Core', bwMult: 0.35, sets: 4, reps: 15, dur: 8 },
    { name: 'Russian Twist', cat: 'Core', bwMult: 0.12, sets: 3, reps: 20, dur: 7 },
    { name: 'Forearm Plank (sec)', cat: 'Core', bwMult: 0, sets: 3, reps: 60, dur: 6 },
  ],
};

async function aiGenerateWorkout() {
  let focus = document.getElementById('ai-workout-focus')?.value || 'auto';
  const level = document.getElementById('ai-workout-level')?.value || 'intermediate';
  const goal  = state.profile?.goal || 'maintain';
  const bw    = state.profile?.weight || 72;

  if (focus === 'auto') {
    const dayCycle = ['push', 'pull', 'legs', 'hiit', 'push', 'pull', 'core'];
    focus = goal === 'cut' && new Date().getDay() % 2 === 1 ? 'hiit' : dayCycle[new Date().getDay()];
  }

  setBtnLoading('btn-ai-workout', true, '✨ AI Generate Today\'s Workout');

  try {
    let generated = null;
    if (state.geminiKey) {
      const prompt = `Create a ${level} ${focus} workout for a ${bw}kg athlete with goal "${goal}". Return ONLY a JSON array of 5-6 exercises with keys: name, cat (Chest/Back/Shoulders/Arms/Legs/Core/Cardio/Full Body), sets, reps, weight (in kg, 0 for bodyweight), duration (minutes), calories (estimated kcal), notes.`;
      const cloud = await callGeminiJSON(prompt);
      if (Array.isArray(cloud) && cloud.length) generated = cloud;
    }

    if (!generated) {
      const lvlMult = level === 'beginner' ? 0.72 : (level === 'advanced' ? 1.22 : 1.0);
      const setAdj  = level === 'beginner' ? -1 : (level === 'advanced' ? 1 : 0);
      const repAdj  = goal === 'cut' ? 2 : (goal === 'bulk' ? -1 : 0);

      const template = AI_WORKOUT_SPLITS[focus] || AI_WORKOUT_SPLITS.full;
      generated = template.map(ex => {
        const weightKg = ex.bwMult ? Math.round((bw * ex.bwMult * lvlMult) / 2.5) * 2.5 : 0;
        const sets = Math.max(2, ex.sets + setAdj);
        const reps = Math.max(5, ex.reps + repAdj);
        return {
          name: ex.name,
          cat: ex.cat,
          sets,
          reps,
          weight: weightKg,
          duration: ex.dur,
          calories: estimateCalBurned(ex.name.includes('Sprint') ? 'Running' : ex.name, ex.dur),
          notes: `AI ${level} · ${goal}`,
        };
      });
    }

    const d = today();
    if (!state.workoutLog[d]) state.workoutLog[d] = [];
    generated.forEach((ex, idx) => {
      state.workoutLog[d].push({
        id: Date.now() + idx + Math.random(),
        name: ex.name,
        cat: ex.cat || getCat(ex.name),
        sets: +ex.sets || 3,
        reps: +ex.reps || 10,
        weight: +ex.weight || 0,
        duration: +ex.duration || 10,
        calories: +ex.calories || estimateCalBurned(ex.name, +ex.duration || 10),
        notes: ex.notes || 'AI Generated',
      });
    });

    save();
    renderWorkoutLog();
    refreshDashboard();
    showToast(`AI built your ${focus.toUpperCase()} workout (${generated.length} exercises)!`, 'success');
  } catch (err) {
    console.error(err);
    showToast('AI workout generation failed.', 'error');
  } finally {
    setBtnLoading('btn-ai-workout', false, '✨ AI Generate Today\'s Workout');
  }
}

// ── 4. AI Natural Language Workout Parser ──
async function aiParseWorkoutPrompt() {
  const input = document.getElementById('ai-workout-prompt');
  const text = (input?.value || '').trim();
  if (!text) {
    showToast('Describe your workout first (e.g. "bench press 4x8 60kg, 20 min run")', 'error');
    return;
  }

  setBtnLoading('btn-ai-workout-parse', true, '✨ AI Log');

  try {
    let items = null;
    if (state.geminiKey) {
      const prompt = `Parse this workout description into exercises: "${text}". Return ONLY a JSON array of objects with keys: name, cat (Chest/Back/Shoulders/Arms/Legs/Core/Cardio/Full Body), sets, reps, weight (in kg, 0 if none), duration (minutes), calories, notes.`;
      const cloud = await callGeminiJSON(prompt);
      if (Array.isArray(cloud) && cloud.length) items = cloud;
    }

    if (!items) {
      const segments = text.split(/,|and|\+|&/i).map(s => s.trim()).filter(Boolean);
      items = segments.map(seg => {
        const srMatch = seg.match(/(\d+)\s*[x×]\s*(\d+)/i);
        const wMatch  = seg.match(/(\d+(?:\.\d+)?)\s*(kg|lbs|lb)\b/i);
        const mMatch  = seg.match(/(\d+)\s*(min|mins|minutes|m)\b/i);

        let cleanName = seg
          .replace(/(\d+)\s*[x×]\s*(\d+)/ig, '')
          .replace(/(\d+(?:\.\d+)?)\s*(kg|lbs|lb)\b/ig, '')
          .replace(/(\d+)\s*(min|mins|minutes|m)\b/ig, '')
          .trim() || seg;
        cleanName = cleanName.replace(/\b\w/g, c => c.toUpperCase());

        const sets = srMatch ? +srMatch[1] : 3;
        const reps = srMatch ? +srMatch[2] : 10;
        let weightKg = 0;
        if (wMatch) {
          const val = parseFloat(wMatch[1]);
          weightKg = wMatch[2].toLowerCase().startsWith('lb') ? +(val / KG_TO_LBS).toFixed(1) : val;
        }
        const duration = mMatch ? +mMatch[1] : Math.max(5, sets * 3);
        const isCardio = /run|jog|cycl|bike|rope|swim|walk|hiit|cardio/i.test(cleanName);

        return {
          name: cleanName,
          cat: getCat(cleanName),
          sets: isCardio && !srMatch ? 1 : sets,
          reps: isCardio && !srMatch ? 1 : reps,
          weight: weightKg,
          duration,
          calories: estimateCalBurned(isCardio ? 'Running' : cleanName, duration),
          notes: 'AI Quick Log',
        };
      });
    }

    const d = today();
    if (!state.workoutLog[d]) state.workoutLog[d] = [];
    items.forEach((ex, idx) => {
      state.workoutLog[d].push({
        id: Date.now() + idx + Math.random(),
        name: ex.name,
        cat: ex.cat || getCat(ex.name),
        sets: +ex.sets || 3,
        reps: +ex.reps || 10,
        weight: +ex.weight || 0,
        duration: +ex.duration || 10,
        calories: +ex.calories || estimateCalBurned(ex.name, +ex.duration || 10),
        notes: ex.notes || '',
      });
    });

    save();
    input.value = '';
    renderWorkoutLog();
    refreshDashboard();
    showToast(`AI logged ${items.length} exercise${items.length > 1 ? 's' : ''}!`, 'success');
  } catch (err) {
    console.error(err);
    showToast('Could not parse workout.', 'error');
  } finally {
    setBtnLoading('btn-ai-workout-parse', false, '✨ AI Log');
  }
}

function clearTodayWorkout() {
  state.workoutLog[today()] = [];
  save();
  renderWorkoutLog();
  refreshDashboard();
  showToast("Cleared today's workout log", 'info');
}

// ─── Firebase Authentication (Google / Phone OTP / Verified Email) ──
const FB_CFG_KEY = 'mt_firebase_config';
const DEFAULT_FIREBASE_CONFIG = {
  apiKey: "AIzaSyA5Ls6gTZpL_dpnnIVdRf_SVupeu6k_uic",
  authDomain: "muscle-tracker-14702.firebaseapp.com",
  projectId: "muscle-tracker-14702",
  storageBucket: "muscle-tracker-14702.firebasestorage.app",
  messagingSenderId: "491994075392",
  appId: "1:491994075392:web:cb6a9b7eb5e404718b63e5",
  measurementId: "G-6V996VJ6V6"
};

function getFirebaseConfig() {
  try {
    const raw = localStorage.getItem(FB_CFG_KEY);
    return raw ? JSON.parse(raw) : DEFAULT_FIREBASE_CONFIG;
  } catch { return DEFAULT_FIREBASE_CONFIG; }
}

function initFirebaseAuth() {
  const cfg = getFirebaseConfig();
  const summaryEl = document.getElementById('firebase-status-summary');
  const inp = document.getElementById('firebase-config-input');

  if (!cfg || !cfg.apiKey || typeof firebase === 'undefined') {
    if (summaryEl) summaryEl.textContent = '⚙️ Connect Firebase Project (Required Once)';
    return;
  }

  try {
    if (!firebase.apps.length) firebase.initializeApp(cfg);
    fbAuth = firebase.auth();
    try { fbDb = firebase.firestore(); } catch {}

    if (inp) inp.value = JSON.stringify(cfg, null, 2);
    if (summaryEl) summaryEl.textContent = '✅ Firebase Connected (' + (cfg.projectId || 'Ready') + ')';

    fbAuth.onAuthStateChanged(async user => {
      if (user) {
        const isEmailPass = user.providerData?.some(p => p.providerId === 'password');
        if (isEmailPass && !user.emailVerified) {
          showToast('Please verify your email via the link sent to your inbox before signing in.', 'error');
          await fbAuth.signOut();
          return;
        }
        currentUser = user;
        load();
        if (fbDb) {
          try {
            const doc = await fbDb.collection('users').doc(user.uid).get();
            if (doc.exists) {
              state = { ...state, ...doc.data() };
              localStorage.setItem(storageKey(), JSON.stringify(state));
            }
          } catch {}
        }
        renderAuthTopbar(user);
        applyUnitLabels();
        restoreProfileInputs();
        renderTargets();
        renderBodyAnalysis();
        renderFoodLog();
        renderWorkoutLog();
        refreshDashboard();
        updateGreeting();
        closeAuthModal();
      } else {
        currentUser = null;
        renderAuthTopbar(null);
      }
    });
  } catch (err) {
    console.error('Firebase init error:', err);
    showToast('Invalid Firebase config. Please check JSON.', 'error');
  }
}

function saveFirebaseConfig() {
  let raw = (document.getElementById('firebase-config-input')?.value || '').trim();
  try {
    // Strip JS single-line and multi-line comments
    raw = raw.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    // Extract { ... } block if full const firebaseConfig = { ... }; was pasted
    const braceMatch = raw.match(/\{[\s\S]*\}/);
    if (braceMatch) raw = braceMatch[0];
    // Quote unquoted object keys ONLY after { or , (avoids touching https:// inside strings)
    raw = raw
      .replace(/([{,]\s*)(['"]?)([a-zA-Z0-9_]+)\2\s*:/g, '$1"$3":')
      .replace(/'([^']*)'/g, '"$1"')
      .replace(/,\s*([}\]])/g, '$1');

    const cfg = JSON.parse(raw);
    if (!cfg.apiKey || !cfg.authDomain) throw new Error('Missing apiKey or authDomain');
    localStorage.setItem(FB_CFG_KEY, JSON.stringify(cfg));
    showToast('Firebase connected! You can now sign in.', 'success');
    initFirebaseAuth();
  } catch {
    showToast('Could not read Firebase config. Paste the { apiKey: ... } block from Firebase Console.', 'error');
  }
}

function ensureAuthReady() {
  if (fbAuth) return true;
  document.getElementById('firebase-config-details').open = true;
  showToast('Connect your Firebase config below first (1-time setup).', 'error');
  return false;
}

function renderAuthTopbar(user) {
  const slot = document.getElementById('auth-topbar-slot');
  if (!slot) return;
  if (!user) {
    slot.innerHTML = `<button type="button" class="btn-auth-pill" onclick="openAuthModal()">Sign In</button>`;
    return;
  }
  const label = user.displayName || user.email || user.phoneNumber || 'Verified User';
  const initial = label[0].toUpperCase();
  const avatar = user.photoURL
    ? `<img src="${user.photoURL}" alt="${label}" />`
    : initial;

  slot.innerHTML = `
    <div class="user-chip" title="${label}">
      <div class="user-avatar">${avatar}</div>
      <span>${label.split('@')[0].slice(0, 14)}</span>
      <button type="button" class="user-signout" onclick="signOutUser()" title="Sign Out">⏻</button>
    </div>`;
}

function openAuthModal() {
  document.getElementById('auth-modal').style.display = 'flex';
}
function closeAuthModal() {
  document.getElementById('auth-modal').style.display = 'none';
}

function switchAuthTab(tab) {
  document.querySelectorAll('.auth-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.auth-panel').forEach(p => p.classList.toggle('active', p.id === `auth-panel-${tab}`));
}

async function signInWithGoogle() {
  if (!ensureAuthReady()) return;
  try {
    const provider = new firebase.auth.GoogleAuthProvider();
    await fbAuth.signInWithPopup(provider);
    showToast('Signed in with Google!', 'success');
  } catch (err) {
    if (err.code === 'auth/popup-blocked') {
      await fbAuth.signInWithRedirect(new firebase.auth.GoogleAuthProvider());
    } else {
      showToast(err.message || 'Google sign-in failed.', 'error');
    }
  }
}

async function sendPhoneOTP() {
  if (!ensureAuthReady()) return;
  const phone = (document.getElementById('auth-phone')?.value || '').trim().replace(/\s+/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    showToast('Enter a valid mobile number with country code (e.g. +919876543210).', 'error');
    return;
  }
  try {
    if (!recaptchaVerifier) {
      recaptchaVerifier = new firebase.auth.RecaptchaVerifier('recaptcha-container', { size: 'normal' });
    }
    phoneConfirmation = await fbAuth.signInWithPhoneNumber(phone, recaptchaVerifier);
    document.getElementById('phone-step-1').style.display = 'none';
    document.getElementById('phone-step-2').style.display = 'block';
    showToast('OTP sent to ' + phone, 'success');
  } catch (err) {
    showToast(err.message || 'Failed to send SMS OTP.', 'error');
  }
}

async function verifyPhoneOTP() {
  const code = (document.getElementById('auth-otp')?.value || '').trim();
  if (!/^\d{6}$/.test(code) || !phoneConfirmation) {
    showToast('Enter the 6-digit SMS OTP code.', 'error');
    return;
  }
  try {
    await phoneConfirmation.confirm(code);
    showToast('Mobile number verified & signed in!', 'success');
  } catch (err) {
    showToast('Invalid OTP code. Please try again.', 'error');
  }
}

function resetPhoneStep() {
  document.getElementById('phone-step-1').style.display = 'block';
  document.getElementById('phone-step-2').style.display = 'none';
}

function validateEmailPass() {
  const email = (document.getElementById('auth-email')?.value || '').trim();
  const pass  = document.getElementById('auth-password')?.value || '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showToast('Enter a valid email address.', 'error');
    return null;
  }
  if (pass.length < 6) {
    showToast('Password must be at least 6 characters.', 'error');
    return null;
  }
  return { email, pass };
}

async function signUpWithEmail() {
  if (!ensureAuthReady()) return;
  const creds = validateEmailPass();
  if (!creds) return;
  try {
    const res = await fbAuth.createUserWithEmailAndPassword(creds.email, creds.pass);
    await res.user.sendEmailVerification();
    await fbAuth.signOut();
    showToast('Verification link sent to ' + creds.email + '. Verify email then sign in!', 'success');
  } catch (err) {
    showToast(err.message || 'Sign up failed.', 'error');
  }
}

async function signInWithEmail() {
  if (!ensureAuthReady()) return;
  const creds = validateEmailPass();
  if (!creds) return;
  try {
    const res = await fbAuth.signInWithEmailAndPassword(creds.email, creds.pass);
    if (!res.user.emailVerified) {
      await res.user.sendEmailVerification();
      await fbAuth.signOut();
      showToast('Email not verified yet. Sent a fresh verification link to ' + creds.email, 'error');
      return;
    }
    showToast('Signed in!', 'success');
  } catch (err) {
    showToast(err.message || 'Invalid email or password.', 'error');
  }
}

async function resetEmailPassword() {
  if (!ensureAuthReady()) return;
  const email = (document.getElementById('auth-email')?.value || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showToast('Enter your email address first.', 'error');
    return;
  }
  try {
    await fbAuth.sendPasswordResetEmail(email);
    showToast('Password reset email sent to ' + email, 'success');
  } catch (err) {
    showToast(err.message || 'Could not send reset email.', 'error');
  }
}

async function signOutUser() {
  if (fbAuth) await fbAuth.signOut();
  currentUser = null;
  showToast('Signed out', 'info');
}

// ─── Cross-OS App Install (Windows, macOS, Linux, Android, iOS) ──
let deferredInstallPrompt = null;

function isStandaloneApp() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function updateInstallButtons() {
  const installed = isStandaloneApp();
  ['btn-install-sidebar', 'btn-install-top'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = installed ? 'none' : '';
  });
}

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstallPrompt = e;
  updateInstallButtons();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  updateInstallButtons();
  showToast('Muscle Tracker installed as an App!', 'success');
});

async function installApp() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') showToast('Installing Muscle Tracker...', 'success');
    deferredInstallPrompt = null;
    return;
  }
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) {
    showToast('iOS/iPadOS: Tap Share (↑) → "Add to Home Screen"', 'info');
  } else if (/Android/i.test(ua)) {
    showToast('Android: Tap Chrome Menu (⋮) → "Install app" or "Add to Home screen"', 'info');
  } else if (/Mac/i.test(ua)) {
    showToast('macOS: Use Chrome/Edge → Address bar Install icon (⊕) or Safari → File → Add to Dock', 'info');
  } else {
    showToast('Desktop: Click the Install icon (⊕) in Chrome/Edge address bar or Menu → Install Muscle Tracker', 'info');
  }
}

window.navigate              = navigate;
window.installApp            = installApp;
window.setUnits              = setUnits;
window.addWater              = addWater;
window.logWeight             = logWeight;
window.saveMeasurements      = saveMeasurements;
window.removeFood            = removeFood;
window.removeWorkout         = removeWorkout;
window.exportData            = exportData;
window.importData            = importData;
window.saveGeminiKey         = saveGeminiKey;
window.aiGenerateMealPlan    = aiGenerateMealPlan;
window.aiParseFoodPrompt     = aiParseFoodPrompt;
window.clearTodayFood        = clearTodayFood;
window.aiGenerateWorkout     = aiGenerateWorkout;
window.aiParseWorkoutPrompt  = aiParseWorkoutPrompt;
window.clearTodayWorkout     = clearTodayWorkout;
window.openAuthModal         = openAuthModal;
window.closeAuthModal        = closeAuthModal;
window.switchAuthTab         = switchAuthTab;
window.saveFirebaseConfig    = saveFirebaseConfig;
window.signInWithGoogle      = signInWithGoogle;
window.sendPhoneOTP          = sendPhoneOTP;
window.verifyPhoneOTP        = verifyPhoneOTP;
window.resetPhoneStep        = resetPhoneStep;
window.signUpWithEmail       = signUpWithEmail;
window.signInWithEmail       = signInWithEmail;
window.resetEmailPassword    = resetEmailPassword;
window.signOutUser           = signOutUser;

document.addEventListener('DOMContentLoaded', () => {
  init();
  initFirebaseAuth();
  updateInstallButtons();
});
