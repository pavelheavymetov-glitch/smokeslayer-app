(() => {
'use strict';

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const KEY = 'smokeslayer';
const Plugins = (window.Capacitor && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins) || null;
const BOSSES = window.BOSSES;
const LAST = BOSSES.length - 1;
const HEALTH = window.HEALTH;
const ARMOR = window.ARMOR;
const LINES = window.LINES;

// через сколько часов без дыма появляется каждый враг и сколько длится его этап
const OPEN = [0, 6, 12, 24, 48, 72, 240, 432, 624];
const PHASE = [6, 6, 12, 24, 24, 168, 192, 192, 96];
const WAIT_FOR_TIME = false;  // на время тестов враги идут подряд; перед запуском вернуть true
const TEST = true;            // кнопка «ещё задания» после дневной нормы; перед запуском false
const PER_DAY = 3;            // заданий в день
const SOS_MS = 3 * 60e3;
const BREATH = 12e3;          // вдох 4 с, пауза 2 с, выдох 6 с

const XP_LEVELS = [100, 300, 600, 1000, 1500, 2200, 3000, 4000, 5500, 7500]; // как в боте
const TRIGGERS = { stress: 'Стресс', coffee: 'После кофе', alcohol: 'Компания, алкоголь', boredom: 'Скука', morning: 'Утром', after_food: 'После еды', nearby: 'Курят рядом', other: 'Другое' };

/* награды из бота: когда выдавать и что подсказывать */
const AWARD_RULES = {
  first_blood: ['выполни 1 задание', () => state.beaten >= 1],
  scout: ['выполни 3 задания', () => state.beaten >= 3],
  streak3: ['продержись 3 дня', () => Math.max(state.bestMs, elapsed()) >= 3 * DAY],
  wormslayer: ['победи Никотинового Червя', () => isBeaten(0)],
  veteran: ['выполни 10 заданий', () => state.beaten >= 10],
  past_withdrawal: ['победи Стража Ломки', () => isBeaten(4)],
  week: ['продержись 7 дней', () => Math.max(state.bestMs, elapsed()) >= 7 * DAY],
  armory: ['собери все 3 части брони', () => ARMOR.every((a) => isBeaten(a.boss))],
  true_name: ['победи Смоукслеера', () => state.finished],
};
const AWARDS = window.AWARDS.filter((a) => AWARD_RULES[a.id]);

/* что бросаем: вопросы как в боте, слова под привычку */
const HABITS = {
  cigs: { name: 'Сигареты', ask: 'Сколько сигарет в день?', eg: 15, price: 'Цена пачки, ₽', egp: 200, perDay: (n) => n, cost: (n, p) => n / 20 * p,
    crave: 'Тянет курить', did: 'закурил', free: 'без дыма', skipped: 'сигарет мимо', hold: 'Не кури', holding: 'не куришь', last: 'Выкури последнюю, если хочешь. А потом жми.' },
  vape: { name: 'Вейп', ask: 'Одноразок или картриджей в неделю?', eg: 2, price: 'Цена одной, ₽', egp: 500, perDay: (n) => n / 7, cost: (n, p) => n * p / 7,
    crave: 'Тянет парить', did: 'сорвался', free: 'без вейпа', skipped: 'одноразок мимо', hold: 'Не пари', holding: 'не паришь', last: 'Сделай последнюю затяжку, если хочешь. А потом жми.' },
  iqos: { name: 'Айкос', ask: 'Сколько стиков в день?', eg: 15, price: 'Цена пачки стиков, ₽', egp: 220, perDay: (n) => n, cost: (n, p) => n / 20 * p,
    crave: 'Тянет курить', did: 'закурил', free: 'без дыма', skipped: 'стиков мимо', hold: 'Не кури', holding: 'не куришь', last: 'Выкури последний стик, если хочешь. А потом жми.' },
  snus: { name: 'Снюс', ask: 'Сколько пакетиков в день?', eg: 10, price: 'Цена банки, ₽', egp: 400, perDay: (n) => n, cost: (n, p) => n / 20 * p,
    crave: 'Тянет кинуть', did: 'сорвался', free: 'без снюса', skipped: 'пакетиков мимо', hold: 'Не кидай', holding: 'не кидаешь', last: 'Кинь последний пакетик, если хочешь. А потом жми.' },
};

const HEROES = { warrior: ['Воин', 'img/warrior.jpg'], mage: ['Маг', 'img/mage.jpg'], ranger: ['Охотник', 'img/ranger.jpg'] };

/* карта: мир 360×1110, верхние 358 точек это нарисованная карта из бота */
const WORLD = { w: 360, h: 1110, art: 358, blend: 70 };   // blend: насколько рисованная карта накрывает местность
const NODES = [
  // место на карте, где значок состояния и где табличка
  { x: 110, y: 1010, badge: [62, 1022], token: [110, 958], plate: [110, 1058] },
  { x: 250, y: 872, badge: [298, 884], token: [250, 816], plate: [250, 920] },
  { x: 105, y: 736, badge: [57, 748], token: [105, 670], plate: [105, 786] },
  { x: 255, y: 604, badge: [303, 616], token: [255, 546], plate: [255, 652] },
  { x: 172, y: 468, badge: [122, 480], token: [172, 406], plate: [172, 518] },
  { x: 151, y: 300, badge: [151, 343], token: [200, 290], plate: [151, 376] },
  { x: 142, y: 204, badge: [109, 199], token: [180, 196], plate: [132, 246] },
  { x: 233, y: 142, badge: [265, 134], token: [296, 138], plate: [252, 174] },
  { x: 180, y: 44, badge: [209, 19], token: [138, 40], plate: [180, 82] },
];

const HEART = 'M1 0h2v1h1v1h1V1h1V0h2v1h1v3H8v1H7v1H6v1H5v1H4V7H3V6H2V5H1V4H0V1h1z';
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  camp: svg('<path d="M12 3c1 3 4 4 4 8a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 2 2 2 0-2-1-4 0-6z"/><path d="M4 20l16-3M20 20L4 17"/>'),
  map: svg('<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>'),
  diary: svg('<path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
  hero: svg('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.500-1-8-4-8-9V6z"/>'),
  sos: svg('<path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="5"/>'),
  sword: svg('<path d="M20 4l-1 5-9 9-4-4 9-9z"/><path d="M5 13l6 6M7 17l-4 4"/>'),
  time: svg('<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>'),
};
const REASONS = ['здоровье', 'семья', 'деньги', 'дышать без одышки'];

const fresh = () => ({
  hero: 'warrior', quitAt: null, lives: 3, bestMs: 0, soulMs: 0, beaten: 0, xp: 0,
  boss: 0, hp: BOSSES[0].hp, seen: [0], reward: null, finished: false, sos: null,
  habit: 'cigs', count: 0, price: 0, reason: '', goalName: '', goalSum: 0, learned: false, coach: false,
  healthSeen: 0, log: [], awards: [], daily: { day: '', used: 0, boss: 0, ids: [] }, dmgAt: 0, away: 0,
});

let state = fresh();
let screen = 'start';
let picked = 0;         // выбранная локация на карте
let pickedStage = 0;    // выбранный этап на экране восстановления
let open = null;        // раскрытое задание
let locked = false;     // пауза после удара, чтобы двойной тап не засчитал два задания
let line = '';          // что сейчас говорит враг
let wasWaiting = false;
let walkFrom = null;    // откуда герой идёт по карте после победы
let breathsShown = 0;   // сколько выдохов уже нарисовано на экране тяги

let step = 0;           // шаг знакомства с игрой

const app = document.getElementById('app');
const modal = document.getElementById('modal');

/* ── сохранение ── */
function restore(saved) {
  const s = { ...fresh(), ...saved };
  // сохранения первой версии знали только Червя
  if (saved.wormHp !== undefined && saved.hp === undefined) {
    if (saved.wormHp <= 0) { s.boss = 1; s.hp = BOSSES[1].hp; s.lives = 3; }
    else s.hp = saved.wormHp;
  }
  delete s.wormHp;
  delete s.rewardSeen;
  delete s.shown;
  if (!BOSSES[s.boss]) { s.boss = 0; s.hp = BOSSES[0].hp; }
  if (s.sos && !s.sos.start) s.sos = null;
  return s;
}
async function load() {
  try {
    const raw = Plugins ? (await Plugins.Preferences.get({ key: KEY })).value : localStorage.getItem(KEY);
    if (raw) state = restore(JSON.parse(raw));
  } catch (e) { console.warn('load failed', e); }
}
function save() {
  const value = JSON.stringify(state);
  if (Plugins) Plugins.Preferences.set({ key: KEY, value }).catch((e) => console.warn(e));
  else { try { localStorage.setItem(KEY, value); } catch (e) { console.warn(e); } }
}

/* ── напоминания (только в приложении: сайт сам их по расписанию слать не умеет) ── */
const REMINDERS = [
  [1, 'Час без дыма. Враг уже нервничает.'],
  [3, '3 часа. Тянет? Зайди и отбей удар.'],
  [6, '6 часов. На тропе появился новый враг.'],
  [12, '12 часов. Тебя уже ждут на тропе.'],
  [24, 'Сутки свободы. На тропе новый враг.'],
  [48, 'Двое суток. Новый враг на тропе.'],
  [72, 'Трое суток. Физическая ломка идёт на спад.'],
  [168, 'Неделя. Это уже твоя победа.'],
  [240, '10 дней. Кто-то новый вышел на тропу.'],
  [432, '18 дней. Новый враг на тропе.'],
  [624, '26 дней. Остался последний.'],
];
async function scheduleReminders(askPermission) {
  if (!Plugins) return;
  try {
    const LN = Plugins.LocalNotifications;
    let perm = await LN.checkPermissions();
    if (perm.display !== 'granted' && askPermission) perm = await LN.requestPermissions();
    if (perm.display !== 'granted') return;
    await LN.cancel({ notifications: REMINDERS.map((_, i) => ({ id: i + 1 })) });
    const list = REMINDERS
      .map(([h, body], i) => ({ id: i + 1, title: 'Smokeslayer', body, at: state.quitAt + h * HOUR }))
      .filter((n) => n.at > Date.now() + 60e3)
      .map(({ at, ...n }) => ({ ...n, schedule: { at: new Date(at) } }));
    if (list.length) await LN.schedule({ notifications: list });
  } catch (e) { console.warn('reminders failed', e); }
}

/* ── расчёты ── */
const elapsed = () => (state.quitAt ? Math.max(0, Date.now() - state.quitAt) : 0);
function duration(ms) {
  const m = Math.floor(ms / 60e3), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d) return `${d} д ${h % 24} ч`;
  if (h) return `${h} ч ${m % 60} м`;
  return `${m} м`;
}
/* стадии идут от целого к мёртвому: [мин. % HP, картинка, подпись] */
function stage(i, hp) {
  const pct = Math.ceil(hp / BOSSES[i].hp * 100);
  return BOSSES[i].stages.find((s) => pct >= s[0]);
}
const art = (name) => `img/b/${name}.jpg`;
const bossArt = (i, hp) => art(stage(i, hp)[1]);
const voice = (i) => LINES[BOSSES[i].id];
const words = () => HABITS[state.habit] || HABITS.cigs;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/* задание в формулировках под привычку */
function quest(pool, i) {
  const q = window.QUESTS[pool][i], v = q.v && q.v[state.habit];
  return v ? { ...q, t: v[0], d: v[1] } : q;
}
function healthText(i) {
  if (state.habit === 'cigs') return HEALTH[i];
  const [title, fact] = window.HEALTH_NO_SMOKE[i];
  return { ...HEALTH[i], title, fact };
}
const healthIndex = () => HEALTH.reduce((n, m, i) => (elapsed() >= m.h * HOUR ? i : n), 0);
const days = () => elapsed() / DAY;
const money = () => Math.floor(days() * words().cost(state.count, state.price || words().egp));
const skipped = () => Math.floor(days() * words().perDay(state.count));
const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const level = () => 1 + XP_LEVELS.filter((x) => state.xp >= x).length;
const resisted = () => state.log.filter((c) => c.ok);
/* враг побеждён раньше срока: следующий появится, когда придёт его время.
   Уже встреченный враг и тот, до чьего срока ты доживал, не прячутся и после срыва */
const waiting = () => WAIT_FOR_TIME && !state.finished && !state.seen.includes(state.boss) && Math.max(elapsed(), state.bestMs) < OPEN[state.boss] * HOUR;
const until = () => duration(Math.max(0, OPEN[state.boss] * HOUR - elapsed()) + 59e3);
const clock = (ms) => { const t = Math.ceil(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const isBeaten = (i) => i < state.boss || (i === state.boss && state.finished);
const isSeen = (i) => state.seen.includes(i) || isBeaten(i);
const pickLine = (list) => {
  let next;
  do { next = list[Math.floor(Math.random() * list.length)]; } while (list.length > 1 && next === line);
  return next;
};
const mood = (i, hp) => pickLine(hp <= BOSSES[i].hp / 4 ? voice(i).low : voice(i).hello);

/* время без дыма само подтачивает врага, но добить его можно только своим ударом */
function applyTime() {
  if (!state.quitAt) return;
  const now = Date.now();
  if (state.finished || waiting() || state.reward !== null || !state.dmgAt) { state.dmgAt = now; return; }
  const rate = BOSSES[state.boss].hp / (PHASE[state.boss] * 2);   // HP в час
  const n = Math.floor((now - state.dmgAt) / HOUR * rate);
  if (n < 1) return;
  state.dmgAt += n / rate * HOUR;
  const dealt = Math.min(n, state.hp - 1);
  if (dealt > 0) { state.hp -= dealt; state.away += dealt; }
  save();
}

/* Как в боте: прошёл дальше места прошлого срыва, вернулась одна жизнь */
function checkSoul() {
  if (!state.soulMs || elapsed() <= state.soulMs || modal.innerHTML) return;
  state.soulMs = 0;
  if (state.lives < 3) {
    state.lives += 1;
    notice('Душа вернулась', 'Ты прошёл дальше места прошлого срыва. Жизнь восстановлена.');
  }
  save();
}

/* Задания: не больше трёх в день, выполненное уходит до завтра */
const pool = () => window.QUESTS[BOSSES[state.boss].id];
function ensureDaily() {
  const today = new Date().toDateString();
  if (state.daily.day !== today) state.daily = { day: today, used: 0, boss: state.boss, ids: [] };
  const d = state.daily;
  if (d.boss !== state.boss) { d.boss = state.boss; d.ids = []; }
  const need = Math.max(0, PER_DAY - d.used);
  d.ids = d.ids.filter((i) => pool()[i]).slice(0, need);
  while (d.ids.length < need) d.ids.push(randomQuest(d.ids));
}
function randomQuest(exclude) {
  let i;
  do { i = Math.floor(Math.random() * pool().length); } while (exclude.includes(i));
  return i;
}
const usedToday = () => (state.daily.day === new Date().toDateString() ? state.daily.used : 0);
const pips = () => `<span class="pips" aria-label="Заданий сегодня: ${usedToday()} из ${PER_DAY}">${Array.from({ length: PER_DAY }, (_, i) => `<i class="${i < usedToday() ? 'on' : ''}"></i>`).join('')}</span>`;

/* ── разметка ── */
function hearts() {
  const icons = [0, 1, 2].map((i) =>
    `<svg viewBox="0 0 9 8" shape-rendering="crispEdges" aria-hidden="true"><path fill="${i < state.lives ? '#e0453a' : '#3a4652'}" d="${HEART}"/></svg>`).join('');
  return `<span class="hearts" role="img" aria-label="Жизни: ${state.lives} из 3">${icons}</span>`;
}
const header = (title, sub, back = true) => `
  <header class="top">
    ${back ? `<button class="back" data-go="camp" aria-label="Назад на главную">${ICONS.back}</button>` : '<span class="spacer"></span>'}
    <div class="title"><h1>${title}</h1><div class="sub">${sub}</div></div>
    <span class="spacer"></span>
  </header>`;

const bar = (pct, cls = '', id = '') => `<div class="bar ${cls}"><i ${id ? `id="${id}"` : ''} style="width:${Math.max(0, Math.min(100, pct))}%"></i></div>`;

function tabbar() {
  const tab = (name, label) => `<button class="tab" data-go="${name}" aria-current="${screen === name}">${ICONS[name]}<span>${label}</span></button>`;
  return `<nav class="tabs">
    ${tab('camp', 'Главная')}${tab('map', 'Карта')}
    <button class="sosbtn" data-go="sos" aria-label="${words().crave}">${ICONS.sos}<span>Тянет!</span></button>
    ${tab('diary', 'Дневник')}${tab('hero', 'Герой')}
  </nav>`;
}

const way = (icon, title, text, cls = '', go = '') => `
  <${go ? `button data-go="${go}"` : 'div'} class="way ${cls}">
    <span class="ico">${ICONS[icon]}</span>
    <span class="waytext"><b>${title}</b><small>${text}</small></span>
    ${go ? '<span class="chev">›</span>' : ''}
  </${go ? 'button' : 'div'}>`;

function howTo() {
  return `<div class="ways">
    ${way('sword', 'Задания: 3 в день', 'Сделай в жизни и нажми «Сделал». Враг получит урон.')}
    ${way('sos', 'Накрыла тяга: красная кнопка', 'Дыши 3 минуты. Это самый сильный удар.', 'hot')}
    ${way('time', 'Время на твоей стороне', `Пока ${words().holding}, враг слабеет сам. Добить нужно самому.`)}
  </div>`;
}

const habitFields = () => {
  const w = words();
  return `
    <div class="chips">${Object.entries(HABITS).map(([id, h]) => `<button class="chip" data-habit="${id}" aria-pressed="${state.habit === id}">${h.name}</button>`).join('')}</div>
    <div class="two">
      <label>${w.ask}<input id="count" type="number" inputmode="decimal" min="0" placeholder="${w.eg}" value="${state.count || ''}"></label>
      <label>${w.price}<input id="price" type="number" inputmode="decimal" min="0" placeholder="${w.egp}" value="${state.price || ''}"></label>
    </div>`;
};
const reasonField = () => `
  <label>Ради чего бросаешь? Напомню, когда накроет
    <input id="reason" maxlength="60" placeholder="своими словами или выбери ниже" value="${esc(state.reason)}"></label>
  <div class="tags">${REASONS.map((r) => `<button data-reason="${r}">${r}</button>`).join('')}</div>`;

function counter() {
  const t = Math.floor(elapsed() / 1000);
  const parts = [[Math.floor(t / 86400), 'дн', 'cd'], [Math.floor(t / 3600) % 24, 'час', 'ch'], [Math.floor(t / 60) % 60, 'мин', 'cm'], [t % 60, 'сек', 'cs']];
  return parts.map(([v, unit, id]) => `<span><b id="${id}">${String(v).padStart(id === 'cd' ? 1 : 2, '0')}</b><i>${unit}</i></span>`).join('');
}

function gains() {
  if (!state.count) return '<button class="row-btn" data-go="setup"><span>Посчитать, сколько денег остаётся</span><b>›</b></button>';
  const goal = state.goalSum > 0 ? `
    <div class="goal">
      <div class="goaltext"><span>${esc(state.goalName || 'Моя цель')}</span><span id="goalnum">${money() >= state.goalSum ? 'накоплено!' : `${num(money())} из ${num(state.goalSum)} ₽`}</span></div>
      ${bar(money() / state.goalSum * 100, 'green', 'goalbar')}
    </div>` : '';
  return `<button class="gains" data-go="setup" aria-label="Изменить расход и цель">
    <span class="gain"><b id="money">${num(money())} ₽</b><i>осталось в кармане</i></span>
    <span class="gain"><b id="skipped">${num(skipped())}</b><i>${words().skipped}</i></span>
    ${goal}
  </button>`;
}

function healthRow() {
  const i = healthIndex(), next = HEALTH[i + 1];
  const from = HEALTH[i].h * HOUR, pct = next ? (elapsed() - from) / (next.h * HOUR - from) * 100 : 100;
  return `<button class="healthrow" data-go="body">
    <img src="img/h/${HEALTH[i].img}.jpg" alt="">
    <span>
      <b>Здоровье: этап ${i + 1} из ${HEALTH.length}</b>
      <i>${next ? `дальше «${healthText(i + 1).title}» через ${duration(next.h * HOUR - elapsed() + 59e3)}` : 'всё восстановление пройдено'}</i>
      ${bar(pct, 'green')}
    </span>
  </button>`;
}

function foeCard() {
  if (state.finished) {
    return `<section class="foe calm"><h2>Тропа пройдена</h2><p>Смоукслеер повержен. Если накроет, красная кнопка внизу всё ещё работает.</p></section>`;
  }
  if (waiting()) {
    return `<section class="foe calm"><h2>Передышка</h2><p>Следующий враг появится через <b id="wait">${until()}</b>. Время без дыма работает на тебя.</p></section>`;
  }
  const i = state.boss, boss = BOSSES[i], known = isSeen(i);
  return `<section class="foe">
    <div class="foehead"><span>${voice(i).place}</span><span>${state.hp} / ${boss.hp} HP</span></div>
    <button class="foemain" data-go="battle" aria-label="В бой">
      ${known ? `<img src="${bossArt(i, state.hp)}" alt="">` : '<span class="unknown">?</span>'}
      <span class="foeside">
        <b>${known ? boss.name : 'Кто-то ждёт'}</b>
        <span class="bubble">${known ? line : 'Подойди ближе…'}</span>
      </span>
    </button>
    ${bar(state.hp / boss.hp * 100, 'big')}
    ${state.away ? `<div class="away">Пока тебя не было, враг ослаб на ${state.away} HP</div>` : ''}
    <div class="how">Как его победить</div>
    ${way('sword', 'Выполнить задание', usedToday() >= PER_DAY ? 'на сегодня всё сделано, завтра новые' : `сегодня осталось ${PER_DAY - usedToday()} из ${PER_DAY}`, usedToday() >= PER_DAY ? '' : 'main', 'battle')}
    ${way('sos', `${words().crave}? Перетерпи`, 'самый сильный удар', 'hot', 'sos')}
    ${way('time', words().hold, `враг сам теряет около ${Math.max(1, Math.round(boss.hp / (PHASE[i] * 2)))} HP в час`, 'plain')}
  </section>`;
}

const views = {
  start: () => {
    const dots = `<div class="dots">${[0, 1, 2, 3].map((i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('')}</div>`;
    const next = (label) => `<div class="bottom">${dots}<button class="btn gold" data-act="next">${label}</button></div>`;
    const top = (title, sub) => `
      <header class="top">
        <button class="back" data-act="prev" aria-label="Назад">${ICONS.back}</button>
        <div class="title"><h1>${title}</h1><div class="sub">${sub}</div></div>
        <span class="spacer"></span>
      </header>`;
    if (step === 0) {
      return `
      <div class="cover"><img src="img/cover.jpg" alt="Smokeslayer: рыцарь перед драконом"></div>
      <div class="body intro">
        <h2 class="center">Никотин держит тебя в плену</h2>
        <p>Это игра, которая помогает бросить. Путь на свободу разбит на <b>9 боёв</b>: в первые часы, дни и недели тебя ждёт свой враг.</p>
        <p>Держишься и бьёшь врагов, идёшь по карте дальше. В конце ждёт Смоукслеер.</p>
        ${next('Дальше')}
      </div>`;
    }
    if (step === 1) {
      return `
      ${top('Что бросаешь?', 'Нужно, чтобы считать деньги')}
      <div class="body setup">
        ${habitFields()}
        <div class="sub center">Цифры можно пропустить и вписать потом</div>
        ${next('Дальше')}
      </div>`;
    }
    if (step === 2) {
      return `
      ${top('Как победить врага', 'У каждого есть здоровье, HP')}
      <div class="body setup">
        ${howTo()}
        <p class="note"><b>Сорвёшься, это не конец.</b> Минус сердце, враг восстановит силы, но пройденный путь останется.</p>
        ${next('Понятно')}
      </div>`;
    }
    return `
    ${top('Кто пойдёт?', 'Только внешний вид, на бой не влияет')}
    <div class="body setup">
      <div class="heroes">${Object.entries(HEROES).map(([id, [name, img]]) => `
        <button class="pick" data-hero="${id}" aria-pressed="${state.hero === id}"><img src="${img}" alt="">${name}</button>`).join('')}
      </div>
      ${reasonField()}
      <div class="bottom">${dots}<div class="sub center">${words().last}</div><button class="btn gold" data-act="start">Я бросаю</button></div>
    </div>`;
  },

  setup: () => `
    ${header('Настройки', 'Всё можно поменять')}
    <div class="body setup">
      ${habitFields()}
      ${reasonField()}
      <details class="hands" ${state.goalSum ? 'open' : ''}>
        <summary>Копить на покупку (необязательно)</summary>
        <div class="two goalfields">
          <label>На что<input id="goalName" maxlength="30" placeholder="наушники" value="${esc(state.goalName)}"></label>
          <label>Цена, ₽<input id="goalSum" type="number" inputmode="numeric" min="0" placeholder="12000" value="${state.goalSum || ''}"></label>
        </div>
      </details>
      <div class="bottom"><button class="btn gold" data-act="saveSpend">Сохранить</button></div>
    </div>`,

  help: () => `
    ${header('Как играть', 'Пройти 9 локаций и победить Смоукслеера', state.learned)}
    <div class="body">
      <h2>Как бить врага</h2>
      ${howTo()}
      <h2>Если сорвался</h2>
      <p>Нажми «Я сорвался» внизу главной. Таймер начнётся заново, минус сердце, враг восстановит силы. Пройденные локации останутся.</p>
      <h2>Что внизу экрана</h2>
      <p><b>Карта</b>: где ты и что впереди.<br><b>Дневник</b>: когда и из-за чего тянет.<br><b>Герой</b>: награды, броня и настройки.</p>
      <p class="note">Опыт, броня и награды это трофеи: на силу ударов они не влияют.</p>
      <div class="bottom"><button class="btn gold" data-act="helpDone">Понятно</button></div>
    </div>`,

  camp: () => {
    const [name, img] = HEROES[state.hero];
    return `
    <div class="body camp">
      <div class="hudrow">
        <button class="hud" data-go="hero" aria-label="Мой герой">
          <img src="${img}" alt="">
          <span><b>${name}</b><i>уровень ${level()}</i></span>
          ${hearts()}
        </button>
        <button class="helpbtn" data-go="help" aria-label="Как играть">?</button>
      </div>
      <div class="counter" role="timer">
        <div class="counterlabel">Ты ${words().free}</div>
        <div class="blocks">${counter()}</div>
        <div class="record">рекорд <span id="best">${duration(Math.max(state.bestMs, elapsed()))}</span> · тяг отбито ${resisted().length}</div>
      </div>
      ${foeCard()}
      ${gains()}
      ${healthRow()}
      ${state.reason ? `<div class="reason">Ради чего: <b>${esc(state.reason)}</b></div>` : ''}
      <button class="link" data-act="relapse">Я сорвался</button>
    </div>`;
  },

  battle: () => {
    // пока награда не забрана, показываем поверженного, а не следующего: пусть будет сюрприз
    const over = state.reward !== null;
    const i = over ? state.reward : state.boss;
    const boss = BOSSES[i];
    const hp = over ? 0 : state.hp;
    const [, img, caption] = stage(i, hp);
    if (!over) ensureDaily();
    const list = over ? '' : state.daily.ids.map((q, slot) => {
      const item = quest(boss.id, q);
      const full = open === slot;
      return `<div class="quest ${full ? 'open' : ''}">
        <button class="text" data-open="${slot}" aria-expanded="${full}">
          <span class="t">${item.t}</span><span class="d">${item.d}</span>
        </button>
        <button class="go" data-done="${slot}">Сделал<b>−${item.dmg}</b></button>
        ${full ? `<button class="other" data-swap="${slot}">Другое задание</button>` : ''}
      </div>`;
    }).join('');
    return `
    ${header(voice(i).place, over ? 'Враг повержен' : `Враг ${i + 1} из ${BOSSES.length}`)}
    <div class="hpwrap">
      <div class="hpname"><b>${boss.name}</b><span>${hp} / ${boss.hp} HP</span></div>
      ${bar(hp / boss.hp * 100, 'big')}
    </div>
    <div class="arena" id="arena">
      <img class="bg" src="${art(img)}" alt="">
      <img class="fg ${hp ? '' : 'dead'}" src="${art(img)}" alt="${boss.name}">
      <div class="bubble say">${line}</div>
      <img class="me" src="${HEROES[state.hero][1]}" alt="">
    </div>
    <div class="caption">${caption}</div>
    ${over ? '' : `
    <div class="quests">
      <div class="row"><strong>Задания на сегодня</strong>${pips()}</div>
      ${state.coach ? '<div class="coach">Твой первый удар: выбери одно задание, сделай его по-настоящему и нажми «Сделал».</div>'
        : list ? '<div class="sub">Сделал в жизни, жми «Сделал»: враг получит урон.</div>' : ''}
      ${list || `<div class="done">
        <p>На сегодня всё. Завтра будут новые. Если накроет раньше, отбивай тягу: это тоже удар.</p>
        <button class="btn red" data-go="sos">${words().crave}</button>
        ${TEST ? '<button class="link" data-act="more">Тест: выдать ещё задания</button>' : ''}
      </div>`}
    </div>`}`;
  },

  sos: () => {
    const s = state.sos, q = quest(s.pool, s.q);
    const foe = s.boss >= 0;
    return `
    <header class="top">
      <button class="back" data-go="camp" aria-label="Назад в лагерь">${ICONS.back}</button>
      <div class="title"><h1>Бой с тягой</h1><div class="sub">Продержись 3 минуты, она пройдёт</div></div>
      <span class="clock" id="clock" role="timer">${clock(Math.max(0, s.end - Date.now()))}</span>
    </header>
    <div class="sos">
      <div class="arena small" id="arena">
        <img class="bg" src="${foe ? bossArt(s.boss, state.hp) : HEROES[state.hero][1]}" alt="">
        <img class="fg" src="${foe ? bossArt(s.boss, state.hp) : HEROES[state.hero][1]}" alt="${foe ? BOSSES[s.boss].name : ''}">
        <div class="bubble say" id="whisper">${whisper()}</div>
      </div>
      ${foe ? `${bar((state.hp - sosHit()) / BOSSES[s.boss].hp * 100, 'big', 'soshp')}
      <div class="hpname"><b>${BOSSES[s.boss].name}</b><span id="soshpn">${state.hp - sosHit()} HP</span></div>
      <div class="charge">Твой удар копится: <b id="sosdmg">−${sosHit()}</b></div>` : ''}
      <div class="breath"><div class="orb" id="orb"></div><b id="phase">Вдох</b></div>
      <div class="hint" id="hint">Дыши вместе с кругом. Отпустит раньше, жми кнопку.</div>
      ${state.reason ? `<div class="reason">Ты бросаешь ради: <b>${esc(state.reason)}</b></div>` : ''}
      <details class="hands"><summary>Занять руки: ${q.t}</summary><p>${q.d}</p><button class="link" data-act="sosSwap">Другое задание</button></details>
      <div class="bottom">
        <button class="btn gold" data-act="sosWin">Отпустило${foe ? ', ударить!' : '!'}</button>
        <button class="link" data-act="relapse">Всё-таки ${words().did}</button>
      </div>
    </div>`;
  },

  map: () => {
    const zoom = app.clientWidth / WORLD.w;
    const here = state.finished ? LAST : state.boss;
    const fogEnd = state.finished ? 0 : Math.max(0, NODES[here].y - 90);
    const n = NODES[picked], seen = isSeen(picked), beaten = isBeaten(picked);
    const current = picked === state.boss && !state.finished;
    const known = picked <= here + 1;
    let text = 'Дорога туда ещё в тумане.';
    if (beaten) text = stage(picked, 0)[2];
    else if (current && waiting()) text = `Враг появится через ${until()}.`;
    else if (current) text = seen ? stage(picked, state.hp)[2] : 'Там кто-то есть. Подойди и узнаешь.';
    else if (known) text = 'Следующая остановка. Кто там живёт, увидишь, когда дойдёшь.';
    const at = walkFrom ?? here;
    return `
    ${header('Тропа освобождения', `Пройдено ${state.finished ? BOSSES.length : state.boss} из ${BOSSES.length} · нажми на место`, false)}
    <div class="scroll" data-scroll>
      <div class="world" style="width:${WORLD.w}px;height:${WORLD.h}px;zoom:${zoom}">
        <canvas id="terrain" width="${WORLD.w / 2}" height="${(WORLD.h - WORLD.art + WORLD.blend) / 2}" style="top:${WORLD.art - WORLD.blend}px;height:${WORLD.h - WORLD.art + WORLD.blend}px"></canvas>
        <img class="maptop" src="img/map_top.jpg" alt="Карта: туманный дом, золотой чертог, таверна и чёрная башня">
        <div class="fog" style="height:${fogEnd}px"></div>
        ${NODES.map((node, i) => {
          const status = isBeaten(i) ? 'beaten' : i === state.boss && !state.finished ? 'current' : 'locked';
          const label = i <= here + 1 ? voice(i).place : '???';
          return `
          <button class="spot ${i === picked ? 'picked' : ''}" data-pick="${i}" style="left:${node.x - 45}px;top:${node.y - 42}px" aria-label="${label}"></button>
          <span class="badge ${status}" style="left:${node.badge[0] - 15}px;top:${node.badge[1] - 15}px">${status === 'beaten' ? '✓' : status === 'current' ? '!' : '?'}</span>
          <button class="plate ${status} ${i === picked ? 'picked' : ''}" data-pick="${i}" style="left:${node.plate[0]}px;top:${node.plate[1]}px">${label}</button>`;
        }).join('')}
        <img class="token" id="token" src="${HEROES[state.hero][1]}" alt="Твой герой здесь" style="left:${NODES[at].token[0] - 20}px;top:${NODES[at].token[1] - 20}px">
      </div>
    </div>
    <div class="sheet">
      ${seen || beaten ? `<img src="${bossArt(picked, beaten ? 0 : state.hp)}" alt="">` : '<span class="unknown">?</span>'}
      <div>
        <b>${known ? voice(picked).place : 'Неизвестное место'}</b>
        <i>${seen || beaten ? BOSSES[picked].name : 'враг неизвестен'}${beaten ? ' · повержен' : ''}</i>
        <p>${text}</p>
      </div>
      ${current && !waiting() ? '<button class="btn gold" data-go="battle">В бой</button>' : ''}
    </div>`;
  },

  diary: () => {
    const all = resisted(), now = Date.now();
    const today = new Date().setHours(0, 0, 0, 0);
    const top = Object.entries(TRIGGERS)
      .map(([id, name]) => [name, state.log.filter((c) => c.why === id).length])
      .filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
    const when = (t) => new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    return `
    ${header('Дневник тяги', 'Что накрывает и как часто', false)}
    <div class="body">
      <div class="stats">
        <div class="stat"><b>${all.filter((c) => c.t >= today).length}</b><span>сегодня</span></div>
        <div class="stat"><b>${all.filter((c) => c.t >= now - 7 * DAY).length}</b><span>за неделю</span></div>
        <div class="stat"><b>${all.length}</b><span>всего отбито</span></div>
      </div>
      ${top.length ? `<h2>Что накрывает</h2>${top.map(([name, n]) => `<div class="cause"><span>${name}</span><span>${n}</span>${bar(n / top[0][1] * 100)}</div>`).join('')}` : ''}
      ${state.log.length ? `<h2>Последние</h2><ul>${state.log.slice(-10).reverse().map((c) => `<li class="entry ${c.ok ? 'ok' : ''}"><b>${c.ok ? 'Отбил' : 'Сорвался'}${c.power ? `, сила ${c.power}` : ''}</b><span>${when(c.t)}${c.why ? ` · ${TRIGGERS[c.why]}` : ''}</span></li>`).join('')}</ul>`
        : `<p class="empty">Пока пусто. Когда накроет, жми красную кнопку внизу: тяга запишется сюда, и станет видно, что её запускает.</p>`}
      <div class="sub center">Заданий выполнено: ${state.beaten}</div>
    </div>`;
  },

  hero: () => {
    const name = HEROES[state.hero][0], lv = level();
    const from = lv > 1 ? XP_LEVELS[lv - 2] : 0, to = XP_LEVELS[lv - 1];
    const got = AWARDS.filter((a) => state.awards.includes(a.id)).length;
    return `
    ${header(name, `Уровень ${lv}`, false)}
    <div class="body">
      <img class="bigart" src="img/hero/${state.hero}_${Math.max(1, state.lives)}.jpg" alt="${name}">
      <div class="center">${hearts()}</div>
      ${bar(to ? (state.xp - from) / (to - from) * 100 : 100, 'green big')}
      <div class="sub center">${to ? `Опыт ${state.xp} из ${to}` : `Опыт ${state.xp}, это максимум`}. Даётся за задания и тягу</div>
      <h2>Броня свободы</h2>
      <div class="sub">Трофеи со стражей трёх дальних локаций</div>
      <div class="armor">${ARMOR.map((a, i) => (isBeaten(a.boss)
        ? `<button data-armor="${i}"><img src="img/hero/${a.img}.jpg" alt=""><span>${a.name}</span></button>`
        : `<button data-armor="${i}"><i aria-hidden="true">?</i><span>ещё не добыта</span></button>`)).join('')}</div>
      <h2>Награды: ${got} из ${AWARDS.length}</h2>
      <ul>${AWARDS.map((a) => {
        const has = state.awards.includes(a.id);
        return `<li class="entry ${has ? 'ok' : ''}"><b>${a.name}</b><span>${has ? a.text : AWARD_RULES[a.id][0]}</span></li>`;
      }).join('')}</ul>
      <button class="row-btn" data-go="setup"><span>Настройки: расход и причина</span><b>›</b></button>
      <button class="row-btn" data-go="help"><span>Как играть</span><b>›</b></button>
      <button class="link" data-act="reset">Начать игру заново</button>
    </div>`;
  },

  body: () => {
    const reached = healthIndex(), i = Math.min(pickedStage, reached), m = healthText(i), next = HEALTH[reached + 1];
    return `
    ${header('Что починилось', `Этап ${reached + 1} из ${HEALTH.length}`)}
    <div class="body">
      <img class="bigart" src="img/h/${m.img}.jpg" alt="">
      <h2 class="center">${m.title}</h2>
      <p class="center">${m.fact}</p>
      ${next ? `<div class="soon">Дальше: ${healthText(reached + 1).title}, через ${duration(next.h * HOUR - elapsed() + 59e3)}</div>` : ''}
      <ul>${HEALTH.map((h, k) => `<li><button class="stagebtn" data-stage="${k}" ${k > reached ? 'disabled' : ''} aria-current="${k === i}"><span>${healthText(k).title}</span><span>${k <= reached ? 'готово' : h.h < 48 ? `${h.h} ч` : `${h.h / 24} дн`}</span></button></li>`).join('')}</ul>
    </div>`;
  },
};

function render() {
  const before = app.querySelector('[data-scroll]')?.scrollTop || 0;
  wasWaiting = waiting();
  const tabs = ['camp', 'map', 'diary', 'hero'].includes(screen) ? tabbar() : '';
  app.innerHTML = `<div class="screen s-${screen}" ${screen === 'map' ? '' : 'data-scroll'}>${views[screen]()}</div>${tabs}`;
  app.querySelector('[data-scroll]').scrollTop = before;
  if (screen === 'map') drawWorld(document.getElementById('terrain'));
}

function go(name) {
  if (name === 'sos') startSos();
  screen = name;
  open = null;
  if (name === 'map') picked = state.finished ? LAST : state.boss;
  if (name === 'body') pickedStage = healthIndex();
  if (name === 'camp') { applyTime(); line = state.finished ? '' : mood(state.boss, state.hp); }
  if (name === 'battle') {
    if (state.reward === null) line = mood(state.boss, state.hp);
    state.away = 0;
  }
  render();
  const scroller = app.querySelector('[data-scroll]');
  scroller.scrollTop = 0;
  if (name === 'map') showHero(scroller);
  if (name === 'battle') reveal();
  if (name === 'camp') setTimeout(() => { checkHealth(); checkAwards(); }, 300);
}

/* карта: прокрутить к герою и провести его от прошлой локации к новой */
function showHero(scroller) {
  const zoom = app.clientWidth / WORLD.w;
  const node = NODES[state.finished ? LAST : state.boss];
  const center = (y) => y * zoom - scroller.clientHeight / 2;
  scroller.scrollTop = center(walkFrom === null ? node.y : NODES[walkFrom].y);
  if (walkFrom === null) return;
  walkFrom = null;
  setTimeout(() => {
    const token = document.getElementById('token');
    if (!token) return;
    token.style.left = `${node.token[0] - 20}px`;
    token.style.top = `${node.token[1] - 20}px`;
    scroller.scrollTo({ top: center(node.y), behavior: 'smooth' });
  }, 500);
}

/* ── окна ── */
function notice(title, text, buttons = '<button class="btn gold" data-act="close">Понятно</button>', extra = '', cls = 'dim') {
  modal.innerHTML = `<div class="overlay ${cls}" role="dialog" aria-modal="true" aria-label="${title}">${extra}<h2>${title}</h2><p>${text}</p>${buttons}</div>`;
}
const close = () => { modal.innerHTML = ''; };

/* новый этап восстановления показываем один раз, в лагере */
function checkHealth() {
  if (screen !== 'camp' || !state.quitAt || modal.innerHTML) return;
  const i = healthIndex();
  if (i <= state.healthSeen) return;
  state.healthSeen = i;
  save();
  notice(healthText(i).title, healthText(i).fact, '<button class="btn gold" data-act="close">Отлично</button>',
    `<div class="tag">В теле что-то починилось</div><img class="boss" src="img/h/${HEALTH[i].img}.jpg" alt="">`, '');
  render();
}
function checkAwards() {
  if (screen !== 'camp' || !state.quitAt || modal.innerHTML) return;
  const got = AWARDS.filter((x) => !state.awards.includes(x.id) && AWARD_RULES[x.id][1]());
  if (!got.length) return;
  // сразу все одним окном, чтобы не закрывать их по очереди
  const xp = got.reduce((sum, x) => sum + x.xp, 0);
  state.awards.push(...got.map((x) => x.id));
  state.xp += xp;
  save();
  render();
  const one = got.length === 1;
  notice(one ? got[0].name : `Наград сразу: ${got.length}`, `${one ? got[0].text : got.map((x) => x.name).join('<br>')}<br>+${xp} опыта`,
    '<button class="btn gold" data-act="close">Забрать</button>', `<div class="tag">${one ? 'Новая награда' : 'Новые награды'}</div><img src="img/gold.jpg" alt="">`, '');
}

function reveal() {
  if (state.reward !== null || state.finished || waiting() || isSeen(state.boss)) return;
  const i = state.boss;
  state.seen.push(i);
  save();
  notice(BOSSES[i].name, `<q>${voice(i).hello[0]}</q><br>${stage(i, state.hp)[2]}`, '<button class="btn gold" data-act="close">К бою</button>',
    `<div class="tag">${voice(i).place}: новый враг</div><img class="boss" src="${bossArt(i, state.hp)}" alt="">`, '');
  render();
}

function showReward() {
  const i = state.reward;
  if (i === null) return;
  const words1 = `<q>${voice(i).last}</q><br>${stage(i, 0)[2]}`;
  if (state.finished) {
    notice('Тропа пройдена!', `${words1}<br>Опыт: ${state.xp}. ${words().free[0].toUpperCase()}${words().free.slice(1)}: ${duration(elapsed())}.`,
      '<button class="btn gold" data-act="stay">В лагерь</button><button class="btn dark" data-act="again">Начать заново</button>',
      `<img class="boss" src="${bossArt(i, 0)}" alt="">`, '');
  } else {
    const next = waiting() ? `<br>Следующий враг появится через ${until()}.` : '';
    notice(`${BOSSES[i].name}: победа!`, `${words1}<br>Жизни восстановлены. Опыт: ${state.xp}.${next}`,
      '<button class="btn gold" data-act="toMap">Идти дальше</button>',
      '<img src="img/gold.jpg" alt="Золотая медаль">', '');
  }
}

/* ── удар: тряска, вспышка, цифра урона, искры ── */
function fx(dmg, big = true) {
  const arena = document.getElementById('arena');
  if (!arena || !dmg) return;
  arena.classList.remove('hit');
  void arena.offsetWidth;
  arena.classList.add('hit');
  const bits = [];
  const add = (cls, text = '') => { const el = document.createElement('div'); el.className = cls; el.textContent = text; arena.appendChild(el); bits.push(el); return el; };
  add('damage', `−${dmg}`);
  if (big) add('slash');
  for (let i = 0; i < (big ? 10 : 5); i++) {
    const s = add('spark');
    s.style.setProperty('--x', `${Math.round(Math.random() * 180 - 90)}px`);
    s.style.setProperty('--y', `${Math.round(Math.random() * 140 - 90)}px`);
  }
  setTimeout(() => bits.forEach((el) => el.remove()), 1100);
  if (navigator.vibrate) navigator.vibrate(big ? 60 : 25);
}

/* ── бой с тягой ── */
const held = () => (state.sos ? Math.min(SOS_MS, Date.now() - state.sos.start) : 0);
const breaths = () => Math.floor(held() / BREATH);
/* удар копится: выдохи плюс добивающий, в полную силу через минуту */
function sosHit() {
  const s = state.sos;
  if (!s || state.finished || s.boss !== state.boss) return 0;
  const q = window.QUESTS[s.pool][s.q];
  return Math.min(state.hp, breaths() * s.per + Math.round(q.dmg * Math.min(1, held() / 60e3)));
}
function whisper() {
  const list = voice(state.sos.boss >= 0 ? state.sos.boss : Math.min(state.boss, LAST)).whisper;
  return list[Math.min(list.length - 1, Math.floor(held() / SOS_MS * list.length))];
}
function randomSosQuest(id, old) {
  let q;
  do { q = Math.floor(Math.random() * window.QUESTS[id].length); } while (q === old);
  return q;
}
/* если бой с тягой ещё идёт, не начинаем заново */
function startSos() {
  if (state.sos && state.sos.end > Date.now()) { breathsShown = breaths(); return; }
  const strikes = !state.finished && !waiting();
  const id = strikes ? BOSSES[state.boss].id : 'worm';
  const q = randomSosQuest(id);
  if (strikes && !isSeen(state.boss)) state.seen.push(state.boss);
  const start = Date.now();
  state.sos = { pool: id, q, boss: strikes ? state.boss : -1, per: Math.ceil(window.QUESTS[id][q].dmg * 2 / (SOS_MS / BREATH)), start, end: start + SOS_MS };
  breathsShown = 0;
  save();
}
function frame() {
  if (screen !== 'sos' || !state.sos) return;
  const t = held(), left = SOS_MS - t;
  const orb = document.getElementById('orb'), phase = document.getElementById('phase');
  if (!orb) return;
  const p = t % BREATH;
  const size = left <= 0 ? 1 : p < 4000 ? .5 + .5 * p / 4000 : p < 6000 ? 1 : 1 - .5 * (p - 6000) / 6000;
  orb.style.transform = `scale(${size})`;
  phase.textContent = left <= 0 ? 'Выдержал!' : p < 4000 ? 'Вдох' : p < 6000 ? 'Держи' : 'Выдох';
  document.getElementById('clock').textContent = clock(Math.max(0, left));
  const w = document.getElementById('whisper');
  if (w.textContent !== whisper()) w.textContent = whisper();
  if (state.sos.boss >= 0) {
    const total = sosHit();
    if (breaths() > breathsShown) fx(Math.min(state.sos.per, state.hp), false);
    document.getElementById('soshp').style.width = `${(state.hp - total) / BOSSES[state.sos.boss].hp * 100}%`;
    document.getElementById('soshpn').textContent = `${state.hp - total} HP`;
    document.getElementById('sosdmg').textContent = `−${total}`;
  }
  breathsShown = breaths();
  if (left <= 0) document.getElementById('hint').textContent = 'Три минуты прошли. Ну что, отпустило?';
}

/* ── действия ── */
const actions = {
  next() { readSetup(); save(); step += 1; render(); app.querySelector('[data-scroll]').scrollTop = 0; },
  prev() { readSetup(); step = Math.max(0, step - 1); render(); },
  helpDone() { state.learned = true; save(); go('camp'); },
  toCamp() { close(); go('camp'); },
  reset() {
    notice('Начать заново?', 'Сотрутся герой, карта, награды и дневник.',
      '<button class="btn red" data-act="confirmReset">Да, стереть всё</button><button class="btn dark" data-act="close">Нет</button>');
  },
  confirmReset() { state = fresh(); step = 0; save(); close(); go('start'); },
  start() {
    readSetup();
    Object.assign(state, { seen: [], learned: true, coach: true });
    state.healthSeen = 0;
    state.quitAt = Date.now();
    state.dmgAt = Date.now();
    save();
    scheduleReminders(true);
    go('battle');   // сразу первый враг и первый удар
  },
  saveSpend() { readSetup(); save(); go('camp'); },
  relapse() {
    notice('Сорвался?',
      `Бывает. Это не конец тропы.<br>Таймер начнётся заново, ты потеряешь одну жизнь, а ${state.finished ? 'Смоукслеер вернётся' : 'враг восстановит силы'}. Пройденные локации и рекорд останутся.`,
      `<button class="btn red" data-act="confirmRelapse">Да, ${words().did}</button><button class="btn dark" data-act="close">Нет, держусь</button>`);
  },
  confirmRelapse() {
    const run = elapsed();
    const i = state.boss;
    const gloat = isSeen(i) ? `<q>${voice(i).gloat}</q><br>` : '';
    state.log = [...state.log, { t: Date.now(), ok: false }].slice(-500);
    state.bestMs = Math.max(state.bestMs, run);
    state.soulMs = run;
    state.lives -= 1;
    const empty = state.lives <= 0;
    if (empty) state.lives = 3;
    Object.assign(state, { quitAt: Date.now(), hp: BOSSES[state.boss].hp, reward: null, finished: false, sos: null, healthSeen: 0, dmgAt: Date.now(), away: 0 });
    save();
    scheduleReminders(false);
    go('camp');
    notice('Встаём и идём дальше', gloat + (empty
      ? 'Жизни кончились, но путь за тобой. Сердца снова полные.'
      : `Ты держался ${run < 60e3 ? 'меньше минуты' : duration(run)}. Пройди дальше этого, и жизнь вернётся.`));
  },
  close,
  more() { state.daily.used = 0; state.daily.ids = []; save(); render(); },
  sosSwap() {
    state.sos.q = randomSosQuest(state.sos.pool, state.sos.q);
    save();
    render();
    app.querySelector('.hands').open = true;
  },
  sosWin() {
    if (!state.sos) return;
    const q = window.QUESTS[state.sos.pool][state.sos.q];
    const time = held();
    const dmg = sosHit();
    state.sos = null;
    state.log = [...state.log, { t: Date.now(), ok: true }].slice(-500);
    const { dealt, killed } = strike(q, dmg);
    save();
    go('camp');
    if (killed) { showReward(); return; }
    const report = dealt ? `Враг получил −${dealt}.` : 'Записал в дневник.';
    notice('Тяга отбита!', `${report}${time < 60e3 ? ' В следующий раз продержись минуту: удар будет сильнее.' : ''}`,
      `<div class="ask">Насколько сильно было?</div>
      <div class="power">${[1, 2, 3, 4, 5].map((n) => `<button data-power="${n}" aria-pressed="false">${n}</button>`).join('')}</div>
      <div class="ask">Что накрыло?</div>
      <div class="chips">${Object.entries(TRIGGERS).map(([id, t]) => `<button class="chip" data-why="${id}">${t}</button>`).join('')}</div>
      <button class="link" data-act="close">Пропустить</button>`);
  },
  toMap() { walkFrom = state.reward; state.reward = null; state.dmgAt = Date.now(); save(); close(); go('map'); },
  stay() { state.reward = null; save(); close(); go('camp'); },
  again() {
    const { hero, habit, count, price, reason, goalName, goalSum, log, awards } = state;
    state = { ...fresh(), hero, habit, count, price, reason, goalName, goalSum, log, awards };
    save(); close(); step = 0; go('start');
  },
};

/* поля настроек: забираем до перерисовки, чтобы не пропали */
function readSetup() {
  const field = (id) => document.getElementById(id);
  const value = (id) => Math.max(0, Math.min(10e6, parseFloat(field(id).value.replace(',', '.')) || 0));
  if (field('count')) { state.count = value('count'); state.price = value('price'); }
  if (field('reason')) state.reason = field('reason').value.trim().slice(0, 60);
  if (field('goalSum')) { state.goalSum = Math.round(value('goalSum')); state.goalName = field('goalName').value.trim().slice(0, 30); }
}

/* засчитать победу над тягой или заданием: опыт, урон и переход к следующему врагу */
function strike(q, dmg) {
  state.beaten += 1;
  state.xp += q.xp;
  if (!dmg) return { dealt: 0, killed: false };
  const dealt = Math.min(dmg, state.hp);
  state.hp -= dealt;
  if (state.hp > 0) return { dealt, killed: false };
  state.reward = state.boss;
  state.lives = 3;
  state.away = 0;
  state.dmgAt = Date.now();
  if (state.boss === LAST) state.finished = true;
  else { state.boss += 1; state.hp = BOSSES[state.boss].hp; }
  return { dealt, killed: true };
}

function done(slot) {
  if (locked || state.reward !== null) return;
  const q = pool()[state.daily.ids[slot]];   // урон и опыт от формулировки не зависят
  if (!q) return;
  locked = true;
  setTimeout(() => { locked = false; }, 900);
  open = null;
  const i = state.boss;
  state.daily.used += 1;
  state.daily.ids.splice(slot, 1);
  const { dealt, killed } = strike(q, q.dmg);
  line = killed ? voice(i).last : pickLine(state.hp <= BOSSES[i].hp / 4 ? voice(i).low : voice(i).hurt);
  save();
  render();
  app.querySelector('[data-scroll]').scrollTo({ top: 0, behavior: 'smooth' });   // удар должно быть видно
  fx(dealt);
  if (killed) setTimeout(showReward, 2600);
  if (state.coach) {
    state.coach = false;
    const first = AWARDS.find((a) => a.id === 'first_blood');
    if (first && !state.awards.includes(first.id)) { state.awards.push(first.id); state.xp += first.xp; }
    save();
    if (!killed) {
      setTimeout(() => notice('Есть первый удар!',
        `Осталось ${PER_DAY - usedToday()} задания на сегодня.<br>Накроет тяга, жми красную кнопку внизу.<br>А пока ${words().holding}, враг слабеет сам.`,
        '<button class="btn gold" data-act="toCamp">На главную</button>', `<div class="tag">Награда «${first.name}», +${first.xp} опыта</div>`), 1400);
    }
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('button');
  if (!el) return;
  const d = el.dataset;
  if (d.go) go(d.go);
  else if (d.act) actions[d.act]();
  else if (d.hero) { readSetup(); state.hero = d.hero; save(); render(); }
  else if (d.reason) { document.getElementById('reason').value = d.reason; readSetup(); save(); }
  else if (d.habit) { readSetup(); if (d.habit !== state.habit) { state.habit = d.habit; state.count = 0; state.price = 0; } save(); render(); }
  else if (d.power) {
    state.log[state.log.length - 1].power = Number(d.power); save();
    el.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
  }
  else if (d.why) { state.log[state.log.length - 1].why = d.why; save(); close(); }
  else if (d.armor !== undefined) {
    const a = ARMOR[Number(d.armor)];
    if (isBeaten(a.boss)) notice(a.name, a.lore);
    else notice('Часть брони', `Её держит страж: ${voice(a.boss).place.toLowerCase()}. Победи его, и она твоя.`);
  }
  else if (d.stage !== undefined) { pickedStage = Number(d.stage); render(); app.querySelector('[data-scroll]').scrollTop = 0; }
  else if (d.pick !== undefined) { picked = Number(d.pick); render(); }
  else if (d.done !== undefined) done(Number(d.done));
  else if (d.open !== undefined) { open = open === Number(d.open) ? null : Number(d.open); render(); }
  else if (d.swap !== undefined) { state.daily.ids[Number(d.swap)] = randomQuest(state.daily.ids); open = null; save(); render(); }
});

/* ── местность нижней тропы: тот же стиль, что у карты из бота ── */
function drawWorld(canvas) {
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const r = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
  const at = ([x, y]) => [x / 2, (y - WORLD.art + WORLD.blend) / 2];

  r(0, 0, W, H, '#2b2427');
  for (let y = 0; y < H; y += 3) {                      // пол с неровными краями
    const left = 17 + Math.floor(rnd() * 9), right = 163 - Math.floor(rnd() * 9);
    r(left, y, right - left, 3, '#2d454b');
  }
  for (let y = 0; y < H; y += 6) {                      // кладка
    r(28, y, 124, 1, '#27393f');
    for (let x = 28 + (y % 12 ? 6 : 0); x < 150; x += 12) r(x, y, 1, 6, '#27393f');
  }
  for (let n = 0; n < 16; n++) {                        // красный дымок
    const x = 14 + rnd() * 130, y = rnd() * H;
    for (let i = 0; i < 26; i++) r(x + i, y + Math.sin(i / 4 + n) * 3, 2, 1, 'rgba(168,86,90,.32)');
  }

  const road = [[180, 1130], [112, 1048], [196, 978], [248, 906], [186, 832], [110, 772], [176, 702], [250, 640], [214, 556], [174, 504], [204, 420], [177, 352]].map(at);
  const trace = () => {
    g.beginPath();
    g.moveTo(...road[0]);
    for (let i = 1; i < road.length - 1; i++) {
      g.quadraticCurveTo(road[i][0], road[i][1], (road[i][0] + road[i + 1][0]) / 2, (road[i][1] + road[i + 1][1]) / 2);
    }
    g.lineTo(...road[road.length - 1]);
    g.stroke();
  };
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = '#2a2320'; g.lineWidth = 17; trace();
  g.strokeStyle = '#5b5045'; g.lineWidth = 13; trace();
  g.setLineDash([2, 4]); g.strokeStyle = '#776a5a'; g.lineWidth = 8; trace();
  g.lineDashOffset = 3; g.strokeStyle = '#453c34'; g.lineWidth = 3; trace();
  g.setLineDash([]);

  const tree = (x, y) => {
    const c = '#17141a';
    r(x, y, 3, 22, c); r(x - 5, y + 4, 5, 2, c); r(x - 7, y, 2, 5, c); r(x + 3, y + 8, 6, 2, c);
    r(x + 8, y + 3, 2, 6, c); r(x - 2, y - 6, 2, 7, c); r(x + 3, y - 3, 2, 4, c); r(x - 3, y + 21, 9, 2, c);
  };
  const rock = (x, y) => {
    r(x + 2, y, 8, 3, '#55666d'); r(x, y + 3, 13, 5, '#3f4d55'); r(x + 1, y + 8, 12, 2, '#222a30');
  };
  const bush = (x, y) => {
    for (let i = 0; i < 22; i++) r(x + rnd() * 16, y + rnd() * 9, 2, 3, i % 3 ? '#1d1b1c' : '#3c3128');
  };
  [[10, 20], [160, 44], [8, 128], [162, 150], [14, 236], [156, 222], [8, 320], [164, 300], [152, 356]].forEach(([x, y]) => tree(x, y));
  [[140, 12], [18, 70], [146, 100], [22, 176], [150, 268], [20, 290], [96, 352], [130, 190]].forEach(([x, y]) => rock(x, y));
  [[30, 30], [136, 62], [40, 116], [14, 210], [128, 300], [70, 250], [144, 330]].forEach(([x, y]) => bush(x, y));

  /* болото червя */
  let [x, y] = at([NODES[0].x, NODES[0].y]);
  const pond = (cx, cy, rx, ry, c) => { for (let i = -ry; i <= ry; i++) { const w = Math.round(rx * Math.sqrt(1 - (i * i) / (ry * ry))); r(cx - w, cy + i, w * 2, 1, c); } };
  pond(x, y, 25, 13, '#243a2b'); pond(x - 2, y - 1, 20, 9, '#3d5c3a'); pond(x - 5, y - 2, 9, 4, '#547a45');
  [[-20, -12], [-17, -15], [19, -9], [22, -13]].forEach(([dx, dy]) => { r(x + dx, y + dy, 1, 12, '#8a9a58'); r(x + dx - 1, y + dy - 3, 3, 4, '#6b4a2c'); });
  [[-10, 4], [6, -5], [11, 5], [-1, 1]].forEach(([dx, dy]) => { r(x + dx, y + dy, 5, 2, '#e6e0d0'); r(x + dx + 5, y + dy, 2, 2, '#c8803a'); });
  r(x - 1, y - 9, 8, 6, '#c9b9a6'); r(x + 1, y - 11, 4, 2, '#c9b9a6'); r(x + 1, y - 13, 1, 2, '#e8b44a'); r(x + 3, y - 14, 1, 3, '#e8b44a'); r(x + 5, y - 13, 1, 2, '#e8b44a'); r(x + 1, y - 7, 1, 1, '#141014'); r(x + 4, y - 7, 1, 1, '#141014');

  /* стоки крысы */
  [x, y] = at([NODES[1].x, NODES[1].y]);
  r(x - 22, y - 14, 44, 27, '#4a535b');
  for (let row = 0; row < 4; row++) for (let i = 0; i < 6; i++) r(x - 22 + i * 8 + (row % 2) * 3, y - 14 + row * 7, 6, 1, '#6a757e');
  r(x - 13, y - 7, 26, 20, '#0d0b0e'); r(x - 10, y - 10, 20, 3, '#0d0b0e');
  for (let i = -9; i <= 9; i += 6) r(x + i, y - 8, 2, 21, '#59626a');
  r(x - 6, y - 1, 2, 2, '#ff6b4a'); r(x + 2, y - 1, 2, 2, '#ff6b4a');
  pond(x, y + 15, 17, 4, '#4f6b3a'); r(x + 10, y - 7, 2, 9, '#6f9148');

  /* хижина ведьмы */
  [x, y] = at([NODES[2].x, NODES[2].y]);
  r(x - 14, y - 2, 28, 17, '#4b3526'); r(x - 14, y + 4, 28, 1, '#35251b'); r(x - 14, y + 10, 28, 1, '#35251b');
  for (let i = 0; i < 16; i++) r(x - 18 + i * 1.15, y - 2 - i, 36 - Math.round(i * 2.3), 1, i % 4 ? '#4c3560' : '#63457c');
  r(x + 3, y - 21, 3, 4, '#4c3560');
  r(x - 4, y + 5, 7, 10, '#170f0c'); r(x - 11, y + 1, 6, 6, '#f0b84a'); r(x - 8, y + 1, 1, 6, '#4b3526');
  r(x + 17, y + 6, 11, 8, '#1a1618'); r(x + 16, y + 5, 13, 2, '#39333a'); r(x + 19, y + 3, 7, 2, '#8fd05a'); r(x + 20, y - 1, 2, 2, '#8fd05a'); r(x + 24, y - 5, 2, 2, '#8fd05a');

  /* лавка торговца */
  [x, y] = at([NODES[3].x, NODES[3].y]);
  for (let i = 0; i < 12; i++) for (let k = -i - 6; k < i + 6; k += 1) r(x + k, y - 17 + i, 1, 1, Math.floor((k + 40) / 5) % 2 ? '#a03a34' : '#d9c9a0');
  r(x - 19, y - 5, 38, 2, '#7a2c28');
  r(x - 16, y - 3, 2, 17, '#5a4128'); r(x + 14, y - 3, 2, 17, '#5a4128');
  r(x - 15, y + 5, 30, 9, '#6b4a2c'); r(x - 15, y + 5, 30, 2, '#8a6238');
  r(x - 9, y + 1, 8, 4, '#3b2a4a'); r(x - 7, y, 4, 1, '#e8b44a'); r(x + 3, y + 1, 3, 4, '#5fb0c0'); r(x + 8, y + 2, 3, 3, '#d06a4a');
  r(x + 19, y + 6, 8, 8, '#7a5430'); r(x + 19, y + 9, 8, 1, '#4f3620'); r(x - 1, y - 9, 2, 4, '#e8b44a');

  /* ворота ломки */
  [x, y] = at([NODES[4].x, NODES[4].y]);
  const stone = '#59606a', dark = '#3b414a';
  [-25, 13].forEach((dx) => {
    r(x + dx, y - 17, 13, 32, stone); r(x + dx, y - 21, 3, 4, stone); r(x + dx + 5, y - 21, 3, 4, stone); r(x + dx + 10, y - 21, 3, 4, stone);
    r(x + dx + 5, y - 10, 3, 5, '#e8b44a'); r(x + dx, y - 1, 13, 1, dark); r(x + dx, y + 7, 13, 1, dark);
  });
  r(x - 12, y - 10, 25, 25, dark); r(x - 9, y - 6, 19, 21, '#0f0c10');
  for (let i = -8; i <= 8; i += 4) r(x + i, y - 6, 1, 21, '#7d858f');
  r(x - 9, y + 2, 19, 1, '#7d858f'); r(x - 3, y - 14, 7, 6, '#a03a34');
}

/* ── таймеры ── */
function tick() {
  if (!state.quitAt) return;
  if ((screen === 'camp' || screen === 'map') && waiting() !== wasWaiting) render();
  if (screen !== 'camp') return;
  const t = Math.floor(elapsed() / 1000);
  const put = (id, v) => { const el = document.getElementById(id); if (el && el.textContent !== v) el.textContent = v; };
  put('cd', String(Math.floor(t / 86400)));
  put('ch', String(Math.floor(t / 3600) % 24).padStart(2, '0'));
  put('cm', String(Math.floor(t / 60) % 60).padStart(2, '0'));
  put('cs', String(t % 60).padStart(2, '0'));
  put('best', duration(Math.max(state.bestMs, elapsed())));
  put('wait', until());
  put('money', `${num(money())} ₽`);
  put('skipped', num(skipped()));
  if (state.goalSum) {
    put('goalnum', money() >= state.goalSum ? 'накоплено!' : `${num(money())} из ${num(state.goalSum)} ₽`);
    const g = document.getElementById('goalbar');
    if (g) g.style.width = `${Math.min(100, money() / state.goalSum * 100)}%`;
  }
  if (t % 10 === 0) { checkSoul(); checkHealth(); checkAwards(); }
}
setInterval(tick, 1000);
setInterval(frame, 200);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  applyTime();
  if (screen === 'camp') render();
  tick();
  frame();
  navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
});

load().then(() => {
  applyTime();
  screen = state.quitAt ? 'camp' : 'start';
  if (state.quitAt && state.sos && Date.now() < state.sos.end + 10 * 60e3) { screen = 'sos'; breathsShown = breaths(); }
  if (state.quitAt && !state.finished) line = mood(state.boss, state.hp);
  if (state.reward !== null) { screen = 'camp'; }
  // у кого прогресс уже есть, один раз показываем правила
  else if (state.quitAt && !state.learned && screen === 'camp') screen = 'help';
  render();
  if (state.reward !== null) showReward();
  else if (state.quitAt) { checkSoul(); checkHealth(); checkAwards(); }
});

if ('serviceWorker' in navigator && !Plugins && location.protocol === 'https:') {
  const hadController = !!navigator.serviceWorker.controller;
  // вышло обновление: один раз перезагружаемся, чтобы не играть в старую версию
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); }, { once: true });
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn(e));
}
})();
