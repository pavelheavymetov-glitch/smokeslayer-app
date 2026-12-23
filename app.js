(() => {
'use strict';

const HOUR = 3600e3;
const KEY = 'smokeslayer';
const Plugins = (window.Capacitor && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins) || null;
const BOSSES = window.BOSSES;
const LAST = BOSSES.length - 1;
// через сколько часов без дыма появляется каждый враг (phase_hours_start из бота)
const OPEN = [0, 6, 12, 24, 48, 72, 240, 432, 624];
const SOS_MS = 3 * 60e3;
const WAIT_FOR_TIME = false;  // на время тестов враги идут подряд; перед запуском вернуть true

const HEROES = { warrior: ['Воин', 'img/warrior.jpg'], mage: ['Маг', 'img/mage.jpg'], ranger: ['Охотник', 'img/ranger.jpg'] };
const MAP_POS = [[70,448],[195,448],[320,448],[320,254],[195,254],[70,254],[70,60],[195,60],[320,60]];

const HEART = 'M1 0h2v1h1v1h1V1h1V0h2v1h1v3H8v1H7v1H6v1H5v1H4V7H3V6H2V5H1V4H0V1h1z';
const BACK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#efe6d2" stroke-width="3" aria-hidden="true"><path d="M15 4l-8 8 8 8"/></svg>';

const fresh = () => ({
  hero: 'warrior', quitAt: null, lives: 3, bestMs: 0, soulMs: 0, beaten: 0, xp: 0,
  boss: 0, hp: BOSSES[0].hp, seen: [0], reward: null, finished: false, shown: [], sos: null,
});

let state = fresh();
let screen = 'start';
let picked = 0;        // выбранный враг на карте
let hit = 0;           // последний урон, для анимации
let open = null;       // раскрытое задание
let locked = false;    // пауза после удара, чтобы двойной тап не засчитал два задания
let hitTimer = 0;
let wasWaiting = false; // чтобы перерисовать лагерь, когда враг появился

const app = document.getElementById('app');
const modal = document.getElementById('modal');

/* ── сохранение ── */
function restore(saved) {
  const s = { ...fresh(), ...saved };
  // сохранения первой версии знали только Червя
  if (saved.wormHp !== undefined && saved.hp === undefined) {
    if (saved.wormHp <= 0) { s.boss = 1; s.hp = BOSSES[1].hp; s.lives = 3; }
    else s.hp = saved.wormHp;
    s.shown = [];
    delete s.wormHp;
    delete s.rewardSeen;
  }
  if (!BOSSES[s.boss]) { s.boss = 0; s.hp = BOSSES[0].hp; }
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
  [48, 'Двое суток без дыма. Новый враг на тропе.'],
  [72, 'Трое суток. Физическая ломка идёт на спад.'],
  [168, 'Неделя без дыма. Это уже твоя победа.'],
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
/* враг побеждён раньше срока: следующий появится, когда придёт его время.
   Если по нему уже били, он остаётся открытым. */
const waiting = () => WAIT_FOR_TIME && !state.finished && state.hp === BOSSES[state.boss].hp && elapsed() < OPEN[state.boss] * HOUR;
const until = () => duration(Math.max(0, OPEN[state.boss] * HOUR - elapsed()) + 59e3);
const clock = (ms) => { const t = Math.ceil(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const isBeaten = (i) => i < state.boss || (i === state.boss && state.finished);
const isSeen = (i) => state.seen.includes(i) || isBeaten(i);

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

/* Три задания на экране. Выполненное или пропущенное заменяется новым. */
const pool = () => window.QUESTS[BOSSES[state.boss].id];
function randomQuest(exclude) {
  let i;
  do { i = Math.floor(Math.random() * pool().length); } while (exclude.includes(i));
  return i;
}
function refill() {
  state.shown = (state.shown || []).filter((i) => pool()[i]).slice(0, 3);
  while (state.shown.length < 3) state.shown.push(randomQuest(state.shown));
}

/* ── разметка ── */
function hearts(cls = '') {
  const icons = [0, 1, 2].map((i) =>
    `<svg viewBox="0 0 9 8" shape-rendering="crispEdges" aria-hidden="true"><path fill="${i < state.lives ? '#e0453a' : '#3a4652'}" d="${HEART}"/></svg>`).join('');
  return `<div class="hearts ${cls}" role="img" aria-label="Жизни: ${state.lives} из 3">${icons}</div>`;
}
const header = (title, sub) => `
  <header class="top">
    <button class="back" data-go="camp" aria-label="Назад в лагерь">${BACK}</button>
    <div class="title"><h1>${title}</h1><div class="sub">${sub}</div></div>
    <div class="spacer"></div>
  </header>`;
const cover = '<div class="cover"><img src="img/cover.jpg" alt="Smokeslayer: рыцарь перед драконом"></div>';

function enemyCard() {
  const boss = BOSSES[state.boss];
  if (state.finished) {
    return `<div class="enemy"><img src="img/gold.jpg" alt=""><div><span class="tag">Победа</span><span class="name">Тропа пройдена</span><span class="sub">Тягу всё равно можно отбивать</span></div></div>`;
  }
  if (waiting()) {
    return `<div class="enemy rest"><i class="unknown" aria-hidden="true">?</i><div><span class="tag">Передышка</span><span class="name">Следующий враг в пути</span><span class="sub">Появится через <span id="wait">${until()}</span></span></div></div>`;
  }
  const known = isSeen(state.boss);
  return `<div class="enemy">
    ${known ? `<img src="${art(stage(state.boss, state.hp)[1])}" alt="">` : '<i class="unknown" aria-hidden="true">?</i>'}
    <div>
      <span class="tag">${known ? 'На тебя напал' : 'Новый враг'}</span>
      <span class="name">${known ? boss.name : 'Кто-то ждёт на тропе'}</span>
      <div class="bar"><i style="width:${state.hp / boss.hp * 100}%"></i></div>
      <span class="sub">${state.hp} / ${boss.hp} HP</span>
    </div>
  </div>`;
}

const views = {
  start: () => `
    ${cover}
    <div class="body">
      <div class="lead">Кто пойдёт по тропе?</div>
      <div class="heroes">${Object.entries(HEROES).map(([id, [name, img]]) => `
        <button class="pick" data-hero="${id}" aria-pressed="${state.hero === id}"><img src="${img}" alt="">${name}</button>`).join('')}
      </div>
      <div class="bottom">
        <div class="lead">Выкури последнюю, если хочешь. А потом жми.</div>
        <button class="btn gold" data-act="start">Я бросаю</button>
      </div>
    </div>`,

  camp: () => {
    const [name, img] = HEROES[state.hero];
    return `
    ${cover}
    <div class="body">
      <div class="hero">
        <img class="portrait" src="${img}" alt="Твой герой">
        <div><h2>${name}</h2>${hearts()}<div class="sub">Опыт ${state.xp}</div></div>
      </div>
      <div class="stats">
        <div class="stat"><b id="now">${duration(elapsed())}</b><span>без дыма</span></div>
        <div class="stat"><b id="best">${duration(Math.max(state.bestMs, elapsed()))}</b><span>рекорд</span></div>
        <div class="stat"><b>${state.beaten}</b><span>тяги отбито</span></div>
      </div>
      ${enemyCard()}
      <div class="bottom">
        ${state.finished || waiting() ? '' : '<button class="btn gold" data-go="battle">В БОЙ</button>'}
        <div class="pair">
          <button class="btn dark" data-go="map">Карта пути</button>
          <button class="btn red" data-go="sos">Тянет курить!</button>
        </div>
        <button class="link" data-act="relapse">Я сорвался</button>
      </div>
    </div>`;
  },

  battle: () => {
    // пока награда не забрана, показываем поверженного, а не следующего: пусть будет сюрприз
    const i = state.reward ?? state.boss;
    const boss = BOSSES[i];
    const over = state.reward !== null;
    const hp = over ? 0 : state.hp;
    const [, img, caption] = stage(i, hp);
    if (!over) refill();
    return `
    ${header(boss.name, over ? 'Повержен' : `Враг ${i + 1} из ${BOSSES.length} · ${boss.when}`)}
    <div class="hpwrap">
      <div class="bar"><i style="width:${hp / boss.hp * 100}%"></i></div>
      <div class="hpnum">${hp} / ${boss.hp} HP</div>
    </div>
    <div class="arena ${hit ? 'shake' : ''}">
      <img class="bg" src="${art(img)}" alt="">
      <img class="fg ${hp ? '' : 'dead'}" src="${art(img)}" alt="${boss.name}">
      ${hit ? `<div class="damage">−${hit}</div>` : ''}
    </div>
    <div class="caption">${caption}</div>
    ${over ? '' : `
    <div class="quests">
      <div class="row"><strong>Твои удары</strong>${hearts('small')}</div>
      ${state.shown.map((q, slot) => {
        const item = pool()[q];
        const full = open === slot;
        return `<div class="quest ${full ? 'open' : ''}">
          <button class="text" data-open="${slot}" aria-expanded="${full}">
            <span class="t">${item.t}</span><span class="d">${item.d}</span>
            ${full ? '' : '<span class="more">читать целиком</span>'}
          </button>
          <button class="go" data-done="${slot}">Сделал −${item.dmg}</button>
          ${full ? `<button class="other" data-swap="${slot}">Другое задание</button>` : ''}
        </div>`;
      }).join('')}
    </div>`}`;
  },

  sos: () => {
    const q = window.QUESTS[state.sos.pool][state.sos.q];
    const left = Math.max(0, state.sos.end - Date.now());
    return `
    ${header('Тяга', 'Она живёт 3–5 минут. Переждём')}
    <div class="sos">
      <div class="clock" id="clock" role="timer">${clock(left)}</div>
      <div class="bar"><i id="clockbar" style="width:${left / SOS_MS * 100}%"></i></div>
      <div class="hint" id="hint">${left ? 'Пока идёт время, сделай это' : 'Три минуты прошли. Ну что, отпустило?'}</div>
      <div class="task"><h2>${q.t}</h2><p>${q.d}</p></div>
      <button class="link" data-act="sosSwap">Другое задание</button>
      <div class="bottom">
        <button class="btn gold" data-act="sosWin">Отбил!</button>
        <button class="link" data-act="relapse">Всё-таки закурил</button>
      </div>
    </div>`;
  },

  map: () => {
    const scale = Math.max(.7, Math.min(1, app.clientWidth / 390, (app.clientHeight - 230) / 560));
    const b = BOSSES[picked];
    const current = picked === state.boss && !state.finished;
    let text = 'Кто это, увидишь, когда дойдёшь.';
    if (isBeaten(picked)) text = stage(picked, 0)[2];
    else if (current && waiting()) text = `Появится через ${until()}.`;
    else if (current) text = isSeen(picked) ? stage(picked, state.hp)[2] : 'Ждёт тебя впереди. Заходи в бой.';
    return `
    ${header('Тропа освобождения', `Пройдено ${state.finished ? BOSSES.length : state.boss} из ${BOSSES.length}`)}
    <div class="map" style="zoom:${scale}">
      <svg class="path" width="390" height="560" fill="none" aria-hidden="true"><path d="M70 448H320V254H70V60H320" stroke="#8a6d34" stroke-width="8" stroke-dasharray="8 10"/></svg>
      ${BOSSES.map((boss, i) => {
        const size = i === LAST ? 104 : 86, [x, y] = MAP_POS[i];
        const now = i === state.boss && !state.finished && !waiting();
        const inner = isSeen(i) ? `<img src="${art(boss.stages[0][1])}" alt="">` : '?';
        const status = isBeaten(i) ? ', повержен' : now ? ', твой текущий враг' : ', пока закрыт';
        return `
        <button class="node ${now ? 'current' : ''} ${isBeaten(i) ? 'beaten' : ''} ${i === LAST ? 'final' : ''}" data-pick="${i}" aria-label="${boss.name}${status}"
          style="width:${size}px;height:${size}px;left:${x - size / 2}px;top:${y - size / 2}px">${inner}</button>
        <div class="label" style="left:${x - 58}px;top:${y + size / 2 + 7}px"><b>${boss.name}</b><span>${isBeaten(i) ? 'повержен' : boss.when}</span></div>`;
      }).join('')}
    </div>
    <div class="card">
      <h2>${b.name}</h2>
      <p>${text}</p>
      ${current && !waiting() ? '<button class="btn gold" data-go="battle">В БОЙ</button>' : ''}
    </div>`;
  },
};

function render() {
  const top = app.scrollTop;
  wasWaiting = waiting();
  app.innerHTML = views[screen]();
  app.scrollTop = top;
}
/* таймер тяги: если ещё идёт, не начинаем заново */
function newSosQuest(old) {
  const known = !state.finished && !waiting() && isSeen(state.boss);
  const id = known ? BOSSES[state.boss].id : 'worm';   // чужих имён в заданиях не показываем
  let q;
  do { q = Math.floor(Math.random() * window.QUESTS[id].length); } while (q === old);
  return { pool: id, q };
}
function startSos() {
  if (state.sos && state.sos.end > Date.now()) return;
  state.sos = { ...newSosQuest(), end: Date.now() + SOS_MS };
  save();
}
function go(name) {
  if (name === 'sos') startSos();
  screen = name;
  hit = 0;
  open = null;
  if (name === 'map') picked = state.boss;
  render();
  app.scrollTop = 0;
  if (name === 'battle') reveal();
}

/* ── окна ── */
function notice(title, text, buttons = '<button class="btn gold" data-act="close">Понятно</button>', extra = '', cls = 'dim') {
  modal.innerHTML = `<div class="overlay ${cls}" role="dialog" aria-modal="true" aria-label="${title}">${extra}<h2>${title}</h2><p>${text}</p>${buttons}</div>`;
}
const close = () => { modal.innerHTML = ''; };

function reveal() {
  if (state.reward !== null || state.finished || isSeen(state.boss)) return;
  const i = state.boss;
  state.seen.push(i);
  save();
  notice(BOSSES[i].name, stage(i, state.hp)[2], '<button class="btn gold" data-act="close">К бою</button>',
    `<div class="tag">Новый враг</div><img class="boss" src="${art(stage(i, state.hp)[1])}" alt="">`, '');
  render();
}

function showReward() {
  const i = state.reward;
  if (i === null) return;
  if (state.finished) {
    notice('Тропа пройдена!', `${stage(i, 0)[2]}<br>Опыт: ${state.xp}. Без дыма: ${duration(elapsed())}.`,
      '<button class="btn gold" data-act="stay">В лагерь</button><button class="btn dark" data-act="again">Начать заново</button>',
      `<img class="boss" src="${art(stage(i, 0)[1])}" alt="">`, '');
  } else {
    const next = waiting() ? `<br>Следующий враг появится через ${until()}.` : '';
    notice(`${BOSSES[i].name}: победа!`, `${stage(i, 0)[2]}<br>Жизни восстановлены. Опыт: ${state.xp}.${next}`,
      '<button class="btn gold" data-act="toMap">Дальше по тропе</button>',
      '<img src="img/gold.jpg" alt="Золотая медаль">', '');
  }
}

/* ── действия ── */
const actions = {
  start() {
    state.quitAt = Date.now();
    save();
    scheduleReminders(true);
    go('camp');
  },
  relapse() {
    notice('Сорвался?',
      'Бывает. Это не конец тропы.<br>Таймер начнётся заново, тропа начнётся с Червя, а ты потеряешь одну жизнь. Рекорд останется.',
      '<button class="btn red" data-act="confirmRelapse">Да, закурил</button><button class="btn dark" data-act="close">Нет, держусь</button>');
  },
  confirmRelapse() {
    const run = elapsed();
    state.bestMs = Math.max(state.bestMs, run);
    state.soulMs = run;
    state.lives -= 1;
    const restart = state.lives <= 0;
    if (restart) state.lives = 3;
    Object.assign(state, { quitAt: Date.now(), boss: 0, hp: BOSSES[0].hp, shown: [], reward: null, finished: false, sos: null });
    save();
    scheduleReminders(false);
    go('camp');
    notice('Встаём и идём дальше', restart
      ? 'Все жизни кончились, герой начинает заново с тремя сердцами.'
      : `Ты держался ${run < 60e3 ? 'меньше минуты' : duration(run)}. Пройди дальше этого, и жизнь вернётся.`);
  },
  close,
  sosSwap() {
    state.sos = { ...newSosQuest(state.sos.q), end: state.sos.end };
    save();
    render();
  },
  sosWin() {
    if (!state.sos) return;
    const q = window.QUESTS[state.sos.pool][state.sos.q];
    // пока следующий враг не появился, отбитая тяга идёт только в счёт и опыт
    const strikes = !state.finished && !waiting() && state.sos.pool === BOSSES[state.boss].id;
    state.sos = null;
    const { dealt, killed } = strike(q, strikes);
    save();
    go('camp');
    if (killed) showReward();
    else notice('Тяга отбита!', `${dealt ? `Враг получил −${dealt}. ` : ''}Всего отбито: ${state.beaten}.`, '<button class="btn gold" data-act="close">В лагерь</button>');
  },
  toMap() { state.reward = null; save(); close(); go('map'); },
  stay() { state.reward = null; save(); close(); go('camp'); },
  again() { const hero = state.hero; state = { ...fresh(), hero }; save(); close(); go('start'); },
};

/* засчитать выполненное задание: опыт, урон и переход к следующему врагу */
function strike(q, strikes) {
  state.beaten += 1;
  state.xp += q.xp;
  if (!strikes) return { dealt: 0, killed: false };
  const dealt = Math.min(q.dmg, state.hp);
  state.hp -= dealt;
  if (state.hp > 0) return { dealt, killed: false };
  state.reward = state.boss;
  state.lives = 3;
  if (state.boss === LAST) state.finished = true;
  else { state.boss += 1; state.hp = BOSSES[state.boss].hp; }
  state.shown = [];
  return { dealt, killed: true };
}

function done(slot) {
  if (locked || state.reward !== null) return;
  const q = pool()[state.shown[slot]];
  locked = true;
  setTimeout(() => { locked = false; }, 900);
  open = null;

  state.shown[slot] = randomQuest(state.shown);
  const { dealt, killed } = strike(q, true);
  hit = dealt;
  clearTimeout(hitTimer);
  hitTimer = setTimeout(() => { hit = 0; document.querySelector('.damage')?.remove(); }, 1100);
  if (killed) setTimeout(showReward, 1500);

  save();
  render();
  app.scrollTo({ top: 0, behavior: 'smooth' });   // удар должно быть видно
  if (navigator.vibrate) navigator.vibrate(60);
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('button');
  if (!el) return;
  const d = el.dataset;
  if (d.go) go(d.go);
  else if (d.act) actions[d.act]();
  else if (d.hero) { state.hero = d.hero; save(); render(); }
  else if (d.pick !== undefined) { picked = Number(d.pick); render(); }
  else if (d.done !== undefined) done(Number(d.done));
  else if (d.open !== undefined) { open = open === Number(d.open) ? null : Number(d.open); hit = 0; render(); }
  else if (d.swap !== undefined) { state.shown[Number(d.swap)] = randomQuest(state.shown); open = null; hit = 0; save(); render(); }
});

/* таймеры: лагерь и карта раз в 10 секунд, тяга каждую секунду */
function tick() {
  if (!state.quitAt || (screen !== 'camp' && screen !== 'map')) return;
  if (waiting() !== wasWaiting) render();
  if (screen !== 'camp') return;
  checkSoul();
  const now = document.getElementById('now'), best = document.getElementById('best'), wait = document.getElementById('wait');
  if (now) now.textContent = duration(elapsed());
  if (best) best.textContent = duration(Math.max(state.bestMs, elapsed()));
  if (wait) wait.textContent = until();
}
function tickSos() {
  if (screen !== 'sos' || !state.sos) return;
  const left = Math.max(0, state.sos.end - Date.now());
  const c = document.getElementById('clock'), bar = document.getElementById('clockbar'), hint = document.getElementById('hint');
  if (c) c.textContent = clock(left);
  if (bar) bar.style.width = `${left / SOS_MS * 100}%`;
  if (hint && !left) hint.textContent = 'Три минуты прошли. Ну что, отпустило?';
}
setInterval(tick, 10e3);
setInterval(tickSos, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  tick();
  tickSos();
  navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
});

load().then(() => {
  screen = state.quitAt ? 'camp' : 'start';
  if (state.quitAt && state.sos && Date.now() < state.sos.end + 10 * 60e3) screen = 'sos';
  render();
  if (state.reward !== null) showReward();
  else if (state.quitAt) checkSoul();
});

if ('serviceWorker' in navigator && !Plugins && location.protocol === 'https:') {
  const hadController = !!navigator.serviceWorker.controller;
  // вышло обновление: один раз перезагружаемся, чтобы не играть в старую версию
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); }, { once: true });
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn(e));
}
})();
