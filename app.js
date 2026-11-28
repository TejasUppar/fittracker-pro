'use strict';
/* ============================================================
   FitTracker Pro – app.js
   Complete logic for nutrition, workout, progress tracking
   ============================================================ */

// ─── State ──────────────────────────────────────────────────
const KEY = 'fittracker_v3';
let state = {
  profile: null,
  targets: null,
  foodLog: {},       // { 'YYYY-MM-DD': [...] }
  workoutLog: {},    // { 'YYYY-MM-DD': [...] }
  weightLog: [],     // [{ date, weight }]
  measurements: [],  // [{ date, chest, waist, ... }]
};

function save() { localStorage.setItem(KEY, JSON.stringify(state)); }
function load() {
  const raw = localStorage.getItem(KEY);
  if (raw) state = JSON.parse(raw);
}

const today = () => new Date().toISOString().slice(0, 10);

// ─── Common Food Database ────────────────────────────────────
const FOOD_DB = [
  { name: 'Chicken Breast (100g)', cal: 165, prot: 31, carb: 0, fat: 3.6, fiber: 0, sugar: 0, sodium: 74 },
  { name: 'Egg (1 whole)', cal: 78, prot: 6, carb: 0.6, fat: 5, fiber: 0, sugar: 0.6, sodium: 62 },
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
  { name: 'Cottage Cheese (100g)', cal: 98, prot: 11, carb: 3.4, fat: 4.3, fiber: 0, sugar: 2.7, sodium: 364 },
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
  'Burpees','Box Jump','Kettle Bell Swing','Battle Ropes',
];

// ─── Workout Templates ───────────────────────────────────────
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
  plugins: { legend: { labels: { color: '#94a3b8', font: { size: 11 } } } },
  scales: {
    x: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,.05)' } },
    y: { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,.05)' } },
  },
};

// ─── BMR / TDEE Calculations ─────────────────────────────────
function calcBMR(profile) {
  const { weight, height, age, gender } = profile;
  if (gender === 'male')
    return 10 * weight + 6.25 * height - 5 * age + 5;   // Mifflin-St Jeor
  return 10 * weight + 6.25 * height - 5 * age - 161;
}

function calcTDEE(profile) {
  return calcBMR(profile) * parseFloat(profile.activity);
}

function calcTargets(profile) {
  const tdee = calcTDEE(profile);
  const { goal, weight } = profile;

  let calories;
  if (goal === 'cut')      calories = Math.round(tdee - 400);
  else if (goal === 'bulk') calories = Math.round(tdee + 350);
  else                      calories = Math.round(tdee);

  // Protein: 1.8-2.4g per kg bodyweight
  const proteinMultiplier = goal === 'bulk' ? 2.2 : (goal === 'cut' ? 2.4 : 2.0);
  const protein = Math.round(weight * proteinMultiplier);

  // Fat: 25-30% of calories
  const fatCals = calories * (goal === 'cut' ? 0.25 : 0.28);
  const fat     = Math.round(fatCals / 9);

  // Carbs: remaining
  const remaining = calories - (protein * 4) - (fat * 9);
  const carbs     = Math.round(remaining / 4);

  // Fiber: 25-38g
  const fiber = goal === 'bulk' ? 38 : 28;

  // Sugar max: 10% of calories
  const sugar = Math.round(calories * 0.1 / 4);

  // Sodium: 2300mg limit
  const sodium = 2300;

  // Water: bodyweight × 0.033 L
  const water = +(weight * 0.033).toFixed(1);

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
  // Devine formula
  const h_in = (height - 152.4) / 2.54;
  if (gender === 'male')   return +(50 + 2.3 * h_in).toFixed(1);
  return +(45.5 + 2.3 * h_in).toFixed(1);
}

function bodyFatEstimate(bmi, age, gender) {
  // Deurenberg formula
  const sex = gender === 'male' ? 1 : 0;
  return +((1.2 * bmi) + (0.23 * age) - (10.8 * sex) - 5.4).toFixed(1);
}

// ─── Navigation ──────────────────────────────────────────────
const PAGES = ['dashboard', 'profile', 'nutrition', 'workout', 'progress'];

function navigate(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + page).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(a => {
    a.classList.toggle('active', a.dataset.page === page);
  });
  document.getElementById('page-title').textContent = {
    dashboard: 'Dashboard', profile: 'Profile & Goals',
    nutrition: 'Nutrition', workout: 'Workouts', progress: 'Progress',
  }[page];
  if (page === 'dashboard') refreshDashboard();
  if (page === 'progress')  refreshProgress();
}

// ─── Profile Form ────────────────────────────────────────────
document.getElementById('profile-form').addEventListener('submit', e => {
  e.preventDefault();
  const profile = {
    name:     document.getElementById('p-name').value.trim() || 'User',
    age:      +document.getElementById('p-age').value,
    gender:   document.getElementById('p-gender').value,
    weight:   +document.getElementById('p-weight').value,
    height:   +document.getElementById('p-height').value,
    activity: document.getElementById('p-activity').value,
    goal:     document.getElementById('p-goal').value,
    targetWeight: +document.getElementById('p-target-weight').value,
    weeks:    +document.getElementById('p-weeks').value,
  };
  if (!profile.age || !profile.weight || !profile.height) {
    alert('Please fill in Age, Weight, and Height at minimum.');
    return;
  }
  state.profile = profile;
  state.targets = calcTargets(profile);
  save();
  renderTargets();
  renderBodyAnalysis();
  document.getElementById('greeting').textContent = `Hi, ${profile.name}! 👋`;
  refreshDashboard();
  alert('✅ Profile saved! Check Dashboard for your targets.');
});

function renderTargets() {
  const t = state.targets;
  if (!t) return;
  const p = state.profile;
  const goalLabel = { cut: '🔥 Fat Loss (Cut)', bulk: '💪 Muscle Gain (Bulk)', maintain: '⚖️ Maintain' }[p.goal];
  document.getElementById('targets-output').innerHTML = `
    <p style="font-size:.82rem;color:var(--text2);margin-bottom:.8rem">
      Goal: <strong style="color:var(--accent)">${goalLabel}</strong>
      &nbsp;|&nbsp; TDEE: <strong>${t.tdee} kcal</strong>
      &nbsp;|&nbsp; BMR: <strong>${t.bmr} kcal</strong>
    </p>
    <div class="targets-grid">
      ${tItem('🔥 Calories',    t.calories, 'kcal/day', 'var(--cal-color)')}
      ${tItem('🥩 Protein',     t.protein,  'g/day',    'var(--prot-color)')}
      ${tItem('🌾 Carbohydrates', t.carbs,  'g/day',    'var(--carb-color)')}
      ${tItem('🫒 Fat',          t.fat,     'g/day',    'var(--fat-color)')}
      ${tItem('🌿 Fiber',        t.fiber,   'g/day',    'var(--green)')}
      ${tItem('🍬 Sugar (max)',  t.sugar,   'g/day',    'var(--yellow)')}
      ${tItem('🧂 Sodium (max)',t.sodium,   'mg/day',   'var(--orange)')}
      ${tItem('💧 Water',        t.water,   'L/day',    'var(--water-color)')}
    </div>
    ${p.targetWeight && p.weeks ? `
    <div style="margin-top:.8rem;background:var(--bg3);border-radius:9px;padding:.7rem 1rem;font-size:.82rem">
      📅 To reach <strong>${p.targetWeight}kg</strong> in <strong>${p.weeks} weeks</strong>:
      you need to ${p.goal === 'cut' ? 'lose' : 'gain'}
      <strong>${Math.abs(p.weight - p.targetWeight).toFixed(1)}kg</strong>
      (~<strong>${(Math.abs(p.weight - p.targetWeight)/p.weeks).toFixed(2)}kg/week</strong>)
    </div>` : ''}
  `;
}

function tItem(label, value, unit, color) {
  return `<div class="target-item" style="border-color:${color}">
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
  const lbm = +(p.weight * (1 - bf/100)).toFixed(1);

  document.getElementById('body-analysis').innerHTML = `
    <div class="metrics-grid">
      ${mItem('BMI', bmi, `<span class="metric-badge ${badge}">${cat}</span>`)}
      ${mItem('Ideal Weight', iw + ' kg', '')}
      ${mItem('Body Fat ~', bf + '%', '')}
      ${mItem('Lean Mass ~', lbm + ' kg', '')}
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

// ─── Dashboard ────────────────────────────────────────────────
function refreshDashboard() {
  const t   = state.targets;
  const log = state.foodLog[today()] || [];
  const wlog= state.workoutLog[today()] || [];

  const totals = sumFood(log);

  if (t) {
    // Macro cards
    setDashCard('cal',   totals.cal,   t.calories, 'kcal');
    setDashCard('prot',  totals.prot,  t.protein,  'g');
    setDashCard('carb',  totals.carb,  t.carbs,    'g');
    setDashCard('fat',   totals.fat,   t.fat,      'g');
    setDashCard('water', 0,            t.water,    'L',  true);

    // Metrics grid
    const p   = state.profile;
    const bmi = calcBMI(p.weight, p.height);
    const [cat, badge] = bmiCategory(bmi);
    document.getElementById('metrics-grid').innerHTML = `
      ${mItem('Weight', p.weight + ' kg', '')}
      ${mItem('Height', p.height + ' cm', '')}
      ${mItem('BMI', bmi, `<span class="metric-badge ${badge}">${cat}</span>`)}
      ${mItem('Goal', { cut:'Fat Loss', bulk:'Muscle Gain', maintain:'Maintain' }[p.goal], '')}
    `;

    // Ring chart
    renderRingChart(totals, t);
  }

  // Workout summary on dash
  if (wlog.length) {
    const calBurned = wlog.reduce((s, w) => s + (w.calories||0), 0);
    document.getElementById('dash-workout-summary').innerHTML = `
      <p style="font-size:.88rem;color:var(--text2)">${wlog.length} exercise${wlog.length>1?'s':''} logged</p>
      <p style="font-size:1.1rem;font-weight:700;color:var(--accent2)">🔥 ${calBurned} kcal burned</p>
      <ul style="margin:.5rem 0 0 1rem;font-size:.8rem;color:var(--text2)">
        ${wlog.slice(0,3).map(w=>`<li>${w.name}</li>`).join('')}
        ${wlog.length>3?`<li>…+${wlog.length-3} more</li>`:''}
      </ul>
    `;
  } else {
    document.getElementById('dash-workout-summary').innerHTML = `<p class="empty-state">No workout logged today.</p>`;
  }

  // 7-day trend chart
  renderTrendChart();
}

function setDashCard(key, val, target, unit, skipVal=false) {
  const pct  = target ? Math.min(100, Math.round(val / target * 100)) : 0;
  const rem  = target - val;
  if (!skipVal) {
    document.getElementById('dash-' + key).textContent = val + unit;
    document.getElementById('dash-' + key + '-rem').textContent =
      rem >= 0 ? `${rem}${unit} remaining` : `${Math.abs(rem)}${unit} over`;
  } else {
    document.getElementById('dash-water').textContent = target + unit;
    document.getElementById('dash-water-rem').textContent = `Target: ${target}L`;
  }
}

function renderRingChart(totals, targets) {
  const labels = ['Protein', 'Carbs', 'Fat', 'Remaining'];
  const pCal   = totals.prot * 4;
  const cCal   = totals.carb * 4;
  const fCal   = totals.fat  * 9;
  const totalConsumed = pCal + cCal + fCal;
  const rem    = Math.max(0, targets.calories - totalConsumed);

  mkChart('ringChart', 'doughnut', {
    labels,
    datasets: [{
      data: [pCal, cCal, fCal, rem],
      backgroundColor: ['#6c63ff','#f9ca24','#fd9644','rgba(255,255,255,.08)'],
      borderWidth: 0,
    }],
  }, {
    cutout: '70%',
    plugins: {
      legend: { display: false },
      tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${ctx.parsed} kcal` } },
    },
  });

  document.getElementById('ring-legend').innerHTML =
    ['🟣 Protein','🟡 Carbs','🟠 Fat','⚫ Remaining'].map((l,i) =>
      `<span><span class="dot" style="background:${'#6c63ff,#f9ca24,#fd9644,rgba(255,255,255,.12)'.split(',')[i]}"></span>${l}</span>`
    ).join('');
}

function renderTrendChart() {
  const days = last7Days();
  const labels = days.map(d => d.slice(5));
  const calData  = days.map(d => sumFood(state.foodLog[d]||[]).cal);
  const protData = days.map(d => sumFood(state.foodLog[d]||[]).prot);

  mkChart('trendChart', 'line', {
    labels,
    datasets: [
      { label: 'Calories (kcal)', data: calData, borderColor: '#ff6584', backgroundColor: 'rgba(255,101,132,.1)', tension: .4, fill: true, yAxisID: 'y' },
      { label: 'Protein (g)',     data: protData, borderColor: '#6c63ff', backgroundColor: 'rgba(108,99,255,.1)', tension: .4, fill: true, yAxisID: 'y1' },
    ],
  }, {
    ...CHART_DEFAULTS,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x:  { ticks: { color: '#94a3b8' }, grid: { color: 'rgba(255,255,255,.05)' } },
      y:  { type: 'linear', position: 'left',  ticks: { color: '#ff6584' }, grid: { color: 'rgba(255,255,255,.05)' } },
      y1: { type: 'linear', position: 'right', ticks: { color: '#6c63ff' }, grid: { drawOnChartArea: false } },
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
      btn.className = 'qf-btn';
      btn.textContent = name.split('(')[0].trim();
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
    name:   document.getElementById('f-name').value,
    meal:   document.getElementById('f-meal').value,
    cal:    Math.round(+document.getElementById('f-cal').value  * qty),
    prot:   +((+document.getElementById('f-prot').value  * qty).toFixed(1)),
    carb:   +((+document.getElementById('f-carb').value  * qty).toFixed(1)),
    fat:    +((+document.getElementById('f-fat').value   * qty).toFixed(1)),
    fiber:  +((+document.getElementById('f-fiber').value * qty).toFixed(1)),
    sugar:  +((+document.getElementById('f-sugar').value * qty).toFixed(1)),
    sodium: Math.round(+document.getElementById('f-sodium').value * qty),
    qty,
  };
  if (!entry.name || !entry.cal) { alert('Please enter at least a name and calories.'); return; }
  const d = today();
  if (!state.foodLog[d]) state.foodLog[d] = [];
  state.foodLog[d].push(entry);
  save();
  renderFoodLog();
  document.getElementById('food-form').reset();
  document.getElementById('f-qty').value = 1;
});

function renderFoodLog() {
  const log = state.foodLog[today()] || [];
  const t   = state.targets;
  const totals = sumFood(log);

  // Progress bars
  if (t) {
    document.getElementById('macro-bars').innerHTML = [
      { label: '🔥 Calories', val: totals.cal,  target: t.calories, unit: 'kcal', color: 'var(--cal-color)' },
      { label: '🥩 Protein',  val: totals.prot, target: t.protein,  unit: 'g',    color: 'var(--prot-color)' },
      { label: '🌾 Carbs',    val: totals.carb, target: t.carbs,    unit: 'g',    color: 'var(--carb-color)' },
      { label: '🫒 Fat',      val: totals.fat,  target: t.fat,      unit: 'g',    color: 'var(--fat-color)' },
    ].map(m => {
      const pct = t ? Math.min(100, Math.round(m.val/m.target*100)) : 0;
      return `<div class="prog-bar-row">
        <div class="prog-bar-label">
          <span>${m.label}</span>
          <span>${m.val}/${m.target}${m.unit}</span>
        </div>
        <div class="prog-bar-track">
          <div class="prog-bar-fill" style="width:${pct}%;background:${m.color}"></div>
        </div>
      </div>`;
    }).join('');
  }

  // Food list
  const listEl = document.getElementById('food-log-list');
  if (!log.length) {
    listEl.innerHTML = '<p class="empty-state">No food logged yet today.</p>';
    document.getElementById('log-totals').innerHTML = '';
    return;
  }

  // Group by meal
  const meals = {};
  log.forEach(item => {
    if (!meals[item.meal]) meals[item.meal] = [];
    meals[item.meal].push(item);
  });

  listEl.innerHTML = Object.entries(meals).map(([meal, items]) => `
    <div style="margin-bottom:.8rem">
      <div style="font-size:.8rem;font-weight:700;color:var(--accent);margin-bottom:.35rem">${meal}</div>
      ${items.map(item => `
        <div class="food-log-item">
          <div>
            <div class="fl-name">${item.name}</div>
            <div class="fl-macros">${item.prot}g P · ${item.carb}g C · ${item.fat}g F</div>
          </div>
          <div style="text-align:right">
            <div style="font-weight:700;color:var(--cal-color)">${item.cal} kcal</div>
            <button class="btn-danger" onclick="removeFood(${item.id})">✕</button>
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
  state.foodLog[d] = (state.foodLog[d]||[]).filter(f => f.id !== id);
  save(); renderFoodLog();
}

function sumFood(log) {
  return log.reduce((acc, f) => ({
    cal:   acc.cal   + (f.cal   || 0),
    prot:  +(acc.prot + (f.prot  || 0)).toFixed(1),
    carb:  +(acc.carb + (f.carb  || 0)).toFixed(1),
    fat:   +(acc.fat  + (f.fat   || 0)).toFixed(1),
    fiber: +(acc.fiber+ (f.fiber || 0)).toFixed(1),
    sodium: acc.sodium + (f.sodium||0),
  }), { cal:0, prot:0, carb:0, fat:0, fiber:0, sodium:0 });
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
    btn.className = 'template-btn';
    btn.textContent = name;
    btn.onclick = () => loadTemplate(name);
    wrap.appendChild(btn);
  });
}

function loadTemplate(name) {
  const exercises = TEMPLATES[name];
  if (!confirm(`Log all ${exercises.length} exercises for "${name}"?`)) return;
  const d = today();
  if (!state.workoutLog[d]) state.workoutLog[d] = [];
  exercises.forEach(ex => {
    state.workoutLog[d].push({
      id: Date.now() + Math.random(),
      name: ex,
      cat: getCat(ex),
      sets: 3, reps: 10, weight: 0,
      duration: 5, calories: estimateCalBurned(ex, 5),
      notes: '',
    });
  });
  save(); renderWorkoutLog();
}

function getCat(ex) {
  const map = { Chest:['Bench','Press','Fly','Push','Dip'], Back:['Pull','Row','Lat','Deadlift','Seated'], Shoulders:['Overhead','Lateral','Face','Arnold'], Arms:['Curl','Tricep','Skull','Hammer'], Legs:['Squat','Leg','Romanian','Calf','Lunge','Hip'], Core:['Plank','Crunch','Russian','Raise','Mountain'], Cardio:['Run','Cycling','Jump','Burpees','Box','Kettle','Battle'] };
  for (const [cat, kw] of Object.entries(map)) {
    if (kw.some(k => ex.includes(k))) return cat;
  }
  return 'Full Body';
}

function estimateCalBurned(name, minutes) {
  const MET = {
    Running: 9.8, Cycling: 7.5, 'Jump Rope': 10, Burpees: 8,
    'Battle Ropes': 9, Plank: 3, default: 5,
  };
  const met = MET[name] || MET.default;
  const w   = state.profile ? state.profile.weight : 70;
  return Math.round((met * 3.5 * w / 200) * minutes);
}

document.getElementById('workout-form').addEventListener('submit', e => {
  e.preventDefault();
  const name     = document.getElementById('w-name').value.trim();
  const duration = +document.getElementById('w-duration').value || 10;
  if (!name) { alert('Please enter an exercise name.'); return; }
  const entry = {
    id:       Date.now(),
    name,
    cat:      document.getElementById('w-cat').value,
    sets:     +document.getElementById('w-sets').value,
    reps:     +document.getElementById('w-reps').value,
    weight:   +document.getElementById('w-weight').value,
    duration,
    calories: +document.getElementById('w-calories').value || estimateCalBurned(name, duration),
    notes:    document.getElementById('w-notes').value,
  };
  const d = today();
  if (!state.workoutLog[d]) state.workoutLog[d] = [];
  state.workoutLog[d].push(entry);
  save(); renderWorkoutLog();
  document.getElementById('workout-form').reset();
});

function renderWorkoutLog() {
  const log  = state.workoutLog[today()] || [];
  const listEl = document.getElementById('workout-log-list');
  if (!log.length) {
    listEl.innerHTML = '<p class="empty-state">No exercises logged today.</p>';
    document.getElementById('workout-summary').innerHTML = '';
    return;
  }
  listEl.innerHTML = log.map(w => `
    <div class="workout-log-item">
      <div>
        <div class="wl-name">${w.name}</div>
        <div class="wl-cat">${w.cat}</div>
        <div class="wl-details">${w.sets ? `${w.sets}×${w.reps}` : ''}${w.weight ? ` @ ${w.weight}kg` : ''} · ${w.duration}min · 🔥${w.calories}kcal</div>
        ${w.notes ? `<div style="font-size:.72rem;color:var(--text2)">${w.notes}</div>` : ''}
      </div>
      <button class="btn-danger" onclick="removeWorkout(${w.id})">✕</button>
    </div>`).join('');

  const totalCal  = log.reduce((s,w) => s + w.calories, 0);
  const totalTime = log.reduce((s,w) => s + w.duration, 0);
  document.getElementById('workout-summary').innerHTML = `
    <div class="total-item"><strong style="color:var(--accent2)">🔥 ${totalCal}</strong> kcal burned</div>
    <div class="total-item"><strong style="color:var(--blue)">⏱ ${totalTime}</strong> min total</div>
    <div class="total-item"><strong style="color:var(--green)">${log.length}</strong> exercises</div>
  `;
}

function removeWorkout(id) {
  const d = today();
  state.workoutLog[d] = (state.workoutLog[d]||[]).filter(w => w.id !== id);
  save(); renderWorkoutLog();
}

// ─── Progress ────────────────────────────────────────────────
function logWeight() {
  const w = +document.getElementById('prog-weight').value;
  const d = document.getElementById('prog-date').value || today();
  if (!w) { alert('Enter a weight value.'); return; }
  const existing = state.weightLog.findIndex(e => e.date === d);
  if (existing >= 0) state.weightLog[existing].weight = w;
  else state.weightLog.push({ date: d, weight: w });
  state.weightLog.sort((a,b) => a.date.localeCompare(b.date));
  save(); refreshProgress();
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
  save(); renderMeasurements();
  alert('✅ Measurements saved!');
}

function refreshProgress() {
  renderWeightChart();
  renderCalChart();
  renderMacroHistChart();
  renderMeasurements();
  // Set today's date default
  document.getElementById('prog-date').value = today();
}

function renderWeightChart() {
  const logs = state.weightLog.slice(-30);
  const goal = state.profile?.targetWeight;
  mkChart('weightChart', 'line', {
    labels: logs.map(l => l.date.slice(5)),
    datasets: [
      { label: 'Body Weight (kg)', data: logs.map(l => l.weight), borderColor: '#6c63ff', backgroundColor: 'rgba(108,99,255,.12)', tension: .4, fill: true },
      ...(goal ? [{ label: 'Goal', data: logs.map(() => goal), borderColor: '#43e97b', borderDash: [5,5], pointRadius: 0 }] : []),
    ],
  }, { ...CHART_DEFAULTS });
}

function renderCalChart() {
  const days = last14Days();
  mkChart('calChart', 'bar', {
    labels: days.map(d => d.slice(5)),
    datasets: [{
      label: 'Calories (kcal)',
      data: days.map(d => sumFood(state.foodLog[d]||[]).cal),
      backgroundColor: 'rgba(255,101,132,.6)',
      borderColor: '#ff6584',
      borderWidth: 1, borderRadius: 5,
    }],
  }, { ...CHART_DEFAULTS });
}

function renderMacroHistChart() {
  const days = last14Days();
  mkChart('macroHistChart', 'bar', {
    labels: days.map(d => d.slice(5)),
    datasets: [
      { label: 'Protein (g)', data: days.map(d => sumFood(state.foodLog[d]||[]).prot), backgroundColor: 'rgba(108,99,255,.7)', borderRadius: 4 },
      { label: 'Carbs (g)',   data: days.map(d => sumFood(state.foodLog[d]||[]).carb), backgroundColor: 'rgba(249,202,36,.7)',  borderRadius: 4 },
      { label: 'Fat (g)',     data: days.map(d => sumFood(state.foodLog[d]||[]).fat),  backgroundColor: 'rgba(253,150,68,.7)',  borderRadius: 4 },
    ],
  }, { ...CHART_DEFAULTS, scales: { ...CHART_DEFAULTS.scales, x: { ...CHART_DEFAULTS.scales.x, stacked: true }, y: { ...CHART_DEFAULTS.scales.y, stacked: true } } });
}

function renderMeasurements() {
  const el = document.getElementById('measurement-history');
  if (!state.measurements.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<h4 style="font-size:.88rem;margin-bottom:.5rem;color:var(--text2)">Measurement History</h4>` +
    state.measurements.slice(0,5).map(m => `
      <div class="meas-entry">
        <span class="meas-date">${m.date}</span>
        ${m.chest  ? `<span>Chest: ${m.chest}cm</span>` : ''}
        ${m.waist  ? `<span>Waist: ${m.waist}cm</span>` : ''}
        ${m.hips   ? `<span>Hips: ${m.hips}cm</span>`  : ''}
        ${m.bicep  ? `<span>Bicep: ${m.bicep}cm</span>` : ''}
        ${m.thigh  ? `<span>Thigh: ${m.thigh}cm</span>` : ''}
        ${m.bf     ? `<span>BF%: ${m.bf}%</span>`       : ''}
      </div>`).join('');
}

// ─── Helpers ─────────────────────────────────────────────────
function last7Days()  { return nDaysAgo(7); }
function last14Days() { return nDaysAgo(14); }
function nDaysAgo(n) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (n - 1 - i));
    return d.toISOString().slice(0, 10);
  });
}

// ─── Init ────────────────────────────────────────────────────
function init() {
  load();

  // Date display
  const now = new Date();
  document.getElementById('today-date').textContent =
    now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
  document.getElementById('prog-date').value = today();

  // Greeting
  const hr = now.getHours();
  const greetWord = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const name = state.profile?.name || 'there';
  document.getElementById('greeting').textContent = `${greetWord}, ${name}! 👋`;

  // Nav
  document.querySelectorAll('.nav-item').forEach(a => {
    a.addEventListener('click', e => { e.preventDefault(); navigate(a.dataset.page); });
  });

  // Hamburger
  document.getElementById('hamburger').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
  });

  // Setup datalists & quick foods
  setupFoodDatalist();
  setupQuickFoods();
  setupExerciseDatalist();
  setupWorkoutTemplates();

  // Restore profile form
  if (state.profile) {
    const p = state.profile;
    document.getElementById('p-name').value          = p.name;
    document.getElementById('p-age').value           = p.age;
    document.getElementById('p-gender').value        = p.gender;
    document.getElementById('p-weight').value        = p.weight;
    document.getElementById('p-height').value        = p.height;
    document.getElementById('p-activity').value      = p.activity;
    document.getElementById('p-goal').value          = p.goal;
    document.getElementById('p-target-weight').value = p.targetWeight;
    document.getElementById('p-weeks').value         = p.weeks;
    renderTargets();
    renderBodyAnalysis();
  }

  renderFoodLog();
  renderWorkoutLog();
  refreshDashboard();
}

// Expose globals needed by inline onclick
window.navigate       = navigate;
window.logWeight      = logWeight;
window.saveMeasurements = saveMeasurements;
window.removeFood     = removeFood;
window.removeWorkout  = removeWorkout;

document.addEventListener('DOMContentLoaded', init);
