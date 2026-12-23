(() => {
'use strict';

const WORM_HP = 45;
const HOUR = 3600e3;
const KEY = 'smokeslayer';
const Plugins = (window.Capacitor && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins) || null;

const HEROES = { warrior: ['Воин', 'img/warrior.jpg'], mage: ['Маг', 'img/mage.jpg'], ranger: ['Рейнджер', 'img/ranger.jpg'] };
const BOSSES = [
  ['Никотиновый Червь', '0–6 часов'], ['Голодная Крыса', '6–12 часов'], ['Никотиновая Ведьма', '12–24 часа'],
  ['Торговец Иллюзиями', 'день 2'], ['Страж Ломки', 'день 3'], ['Призрак Привычки', 'дни 4–10'],
  ['Иллюзия Удовольствия', 'дни 11–18'], ['Социальный Провокатор', 'дни 19–26'], ['Смоукслеер', 'дни 27–30'],
];
const MAP_POS = [[70,448],[195,448],[320,448],[320,254],[195,254],[70,254],[70,60],[195,60],[320,60]];

const HEART = 'M1 0h2v1h1v1h1V1h1V0h2v1h1v3H8v1H7v1H6v1H5v1H4V7H3V6H2V5H1V4H0V1h1z';
const BACK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#efe6d2" stroke-width="3" aria-hidden="true"><path d="M15 4l-8 8 8 8"/></svg>';

const fresh = () => ({
  hero: 'warrior', quitAt: null, lives: 3, bestMs: 0, soulMs: 0,
  beaten: 0, xp: 0, wormHp: WORM_HP, rewardSeen: false, shown: [],
});

let state = fresh();
let screen = 'start';
let picked = 0;      // выбранный враг на карте
let hit = 0;         // последний урон, для анимации

const app = document.getElementById('app');
const modal = document.getElementById('modal');

/* ── сохранение ── */
async function load() {
  let raw = null;
  try {
    raw = Plugins ? (await Plugins.Preferences.get({ key: KEY })).value : localStorage.getItem(KEY);
    if (raw) state = { ...fresh(), ...JSON.parse(raw) };
  } catch (e) { console.warn('load failed', e); }
}
function save() {
  const value = JSON.stringify(state);
  if (Plugins) Plugins.Preferences.set({ key: KEY, value }).catch((e) => console.warn(e));
  else { try { localStorage.setItem(KEY, value); } catch (e) { console.warn(e); } }
}

/* ── напоминания (только в приложении: сайт сам их по расписанию слать не умеет) ── */
const REMINDERS = [
  [1, 'Час без дыма. Червь уже нервничает.'],
  [3, '3 часа. Тянет? Зайди и добей паразита.'],
  [6, '6 часов. Самое острое позади.'],
  [24, 'Сутки свободы. Загляни в лагерь.'],
  [48, 'Двое суток без дыма. Так держать.'],
  [72, 'Трое суток. Физическая ломка идёт на спад.'],
  [168, 'Неделя без дыма. Это уже твоя победа.'],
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
/* Как в боте: прошёл дальше места прошлого срыва, вернулась одна жизнь */
function checkSoul() {
  if (!state.soulMs || elapsed() <= state.soulMs) return;
  state.soulMs = 0;
  if (state.lives < 3) {
    state.lives += 1;
    notice('Душа вернулась', 'Ты прошёл дальше места прошлого срыва. Жизнь восстановлена.');
  }
  save();
}
/* Три задания на экране. Выполненное или пропущенное заменяется новым. */
function refill() {
  const all = window.WORM_QUESTS;
  state.shown = (state.shown || []).filter((i) => all[i]).slice(0, 3);
  while (state.shown.length < 3) {
    const i = Math.floor(Math.random() * all.length);
    if (!state.shown.includes(i)) state.shown.push(i);
  }
}
function swap(slot) {
  const old = state.shown[slot];
  let i = old;
  while (state.shown.includes(i)) i = Math.floor(Math.random() * window.WORM_QUESTS.length);
  state.shown[slot] = i;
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

const views = {
  start: () => `
    <div class="cover"><img src="img/cover.jpg" alt="Smokeslayer: рыцарь перед драконом"></div>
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
    const dead = state.wormHp <= 0;
    return `
    <div class="cover"><img src="img/cover.jpg" alt="Smokeslayer: рыцарь перед драконом"></div>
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
      <div class="enemy">
        <img src="${dead ? 'img/gold.jpg' : 'img/worm_thumb.jpg'}" alt="">
        <div>
          <span class="tag">${dead ? 'Победа' : 'На тебя напал'}</span>
          <span class="name">${dead ? 'Червь повержен' : 'Никотиновый Червь'}</span>
          ${dead ? '<span class="sub">Следующий враг появится в новой версии</span>'
                 : `<div class="bar"><i style="width:${state.wormHp / WORM_HP * 100}%"></i></div><span class="sub">${state.wormHp} / ${WORM_HP} HP</span>`}
        </div>
      </div>
      <div class="bottom">
        <button class="btn gold" data-go="battle">${dead ? 'ОТБИТЬ ТЯГУ' : 'В БОЙ'}</button>
        <div class="pair">
          <button class="btn dark" data-go="map">Карта пути</button>
          <button class="btn red" data-go="battle">Тянет курить!</button>
        </div>
        <button class="link" data-act="relapse">Я сорвался</button>
      </div>
    </div>`;
  },

  battle: () => {
    refill();
    const hp = state.wormHp, dead = hp <= 0, hurt = !dead && hp <= 25;
    const sprite = dead ? 'worm_0' : hurt ? 'worm_50' : 'worm_100';
    const taunt = dead ? '…' : hurt ? 'Эй, ты чего?! Хватит!' : hp < WORM_HP ? 'Ай! Это было больно.' : 'Ну что, по одной?';
    return `
    ${header('Никотиновый Червь', dead ? 'Повержен' : 'Первые 6 часов без дыма')}
    <div class="hpwrap">
      <div class="bar"><i style="width:${Math.max(0, hp) / WORM_HP * 100}%"></i></div>
      <div class="hpnum">${Math.max(0, hp)} / ${WORM_HP} HP</div>
    </div>
    <div class="arena ${hit ? 'shake' : ''}">
      <img class="${dead ? 'dead' : ''}" src="img/${sprite}.jpg" alt="${dead ? 'Червь повержен' : 'Никотиновый Червь'}">
      <div class="bubble">${taunt}</div>
      ${hit && !dead ? `<div class="damage">−${hit}</div>` : ''}
    </div>
    <div class="quests">
      <div class="row"><strong>${dead ? 'Отбей тягу' : 'Твои удары'}</strong>${hearts('small')}</div>
      ${state.shown.map((q, slot) => {
        const item = window.WORM_QUESTS[q];
        return `<div class="quest">
          <button class="text" data-info="${q}"><span class="t">${item.t}</span><span class="d">${item.d}</span></button>
          <button class="go" data-done="${slot}">Сделал${dead ? '' : ' −' + item.dmg}</button>
        </div>`;
      }).join('')}
    </div>`;
  },

  map: () => {
    const s = BOSSES[picked];
    const dead = state.wormHp <= 0;
    return `
    ${header('Тропа освобождения', '30 дней, 9 врагов')}
    <div class="map" style="zoom:${Math.min(1, app.clientWidth / 390)}">
      <svg class="path" width="390" height="560" fill="none" aria-hidden="true"><path d="M70 448H320V254H70V60H320" stroke="#8a6d34" stroke-width="8" stroke-dasharray="8 10"/></svg>
      ${BOSSES.map(([name, when], i) => {
        const size = i === 8 ? 104 : 86, [x, y] = MAP_POS[i];
        const inner = i === 0 ? '<img src="img/worm_thumb.jpg" alt="">' : '?';
        return `
        <button class="node ${i === 0 && !dead ? 'current' : ''} ${i === 8 ? 'final' : ''}" data-pick="${i}" aria-label="${name}${i ? ', пока закрыт' : ''}"
          style="width:${size}px;height:${size}px;left:${x - size / 2}px;top:${y - size / 2}px">${inner}</button>
        <div class="label" style="left:${x - 58}px;top:${y + size / 2 + 7}px"><b>${name}</b><span>${when}</span></div>`;
      }).join('')}
    </div>
    <div class="card">
      <h2>${s[0]}</h2>
      <p>${picked ? 'Кто это, увидишь, когда дойдёшь.' : dead ? 'Повержен. От него осталась корона.' : 'Мелкий голодный паразит. Без никотина он издыхает.'}</p>
      ${picked === 0 && !dead ? '<button class="btn gold" data-go="battle">В БОЙ</button>' : ''}
    </div>`;
  },
};

function render() {
  app.innerHTML = views[screen]();
}
function go(name) {
  screen = name;
  hit = 0;
  app.scrollTop = 0;
  render();
}

/* ── окна ── */
function notice(title, text, buttons = '<button class="btn gold" data-act="close">Понятно</button>', extra = '', cls = 'dim') {
  modal.innerHTML = `<div class="overlay ${cls}" role="dialog" aria-modal="true" aria-label="${title}">${extra}<h2>${title}</h2><p class="full">${text}</p>${buttons}</div>`;
}
const close = () => { modal.innerHTML = ''; };

function reward() {
  state.rewardSeen = true;
  save();
  notice('Червь повержен!',
    'Первый враг пал, самое начало пройдено. Но Червь успел послать за тобой свою свору.',
    '<button class="btn gold" data-act="toMap">Дальше по тропе</button>',
    '<img src="img/gold.jpg" alt="Золотая медаль">', '');
  modal.querySelector('.full').insertAdjacentHTML('afterend', `<div class="xp">Опыт: ${state.xp}</div>`);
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
      `Бывает. Это не конец тропы.\nТаймер начнётся заново, Червь восстановит силы, ты потеряешь одну жизнь. Рекорд останется.`,
      '<button class="btn red" data-act="confirmRelapse">Да, закурил</button><button class="btn dark" data-act="close">Нет, держусь</button>');
  },
  confirmRelapse() {
    const run = elapsed();
    state.bestMs = Math.max(state.bestMs, run);
    state.soulMs = run;
    state.lives -= 1;
    const restart = state.lives <= 0;
    if (restart) state.lives = 3;
    state.quitAt = Date.now();
    state.wormHp = WORM_HP;
    state.rewardSeen = false;
    save();
    scheduleReminders(false);
    go('camp');
    notice('Встаём и идём дальше', restart
      ? 'Все жизни кончились, герой начинает тропу заново с тремя сердцами.'
      : `Ты держался ${duration(run)}. Пройди дальше этого, и жизнь вернётся.`);
  },
  close,
  toMap() { close(); go('map'); },
};

function done(slot) {
  const q = window.WORM_QUESTS[state.shown[slot]];
  const wasAlive = state.wormHp > 0;
  state.beaten += 1;
  state.xp += q.xp;
  state.wormHp = Math.max(0, state.wormHp - q.dmg);
  hit = wasAlive ? q.dmg : 0;
  swap(slot);
  save();
  render();
  if (navigator.vibrate) navigator.vibrate(60);
  if (wasAlive && state.wormHp === 0 && !state.rewardSeen) setTimeout(reward, 1500);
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
  else if (d.info !== undefined) {
    const q = window.WORM_QUESTS[Number(d.info)];
    const slot = state.shown.indexOf(Number(d.info));
    notice(q.t, q.d, `<button class="btn gold" data-act="close">Понятно</button><button class="btn dark" data-swap="${slot}">Другое задание</button>`);
  }
  if (d.swap !== undefined) { swap(Number(d.swap)); save(); close(); hit = 0; render(); }
});

/* таймер в лагере */
setInterval(() => {
  if (screen !== 'camp' || !state.quitAt) return;
  checkSoul();
  const now = document.getElementById('now'), best = document.getElementById('best');
  if (now) now.textContent = duration(elapsed());
  if (best) best.textContent = duration(Math.max(state.bestMs, elapsed()));
}, 10e3);

load().then(() => {
  screen = state.quitAt ? 'camp' : 'start';
  render();
  if (state.quitAt) checkSoul();
});

if ('serviceWorker' in navigator && !Plugins && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn(e));
}
})();
