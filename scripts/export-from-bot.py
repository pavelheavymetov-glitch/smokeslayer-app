"""Перенести боссов, подписи, задания и картинки из бота в игру (www/data.js и www/img/b).
Ждёт, что папка svoboda_bot лежит рядом с этим проектом. После запуска: python3 scripts/build-sw.py"""
import ast, json, os, re, subprocess, pathlib, tempfile
APP = pathlib.Path(__file__).resolve().parent.parent / 'www'
BOT = APP.parent.parent / 'svoboda_bot'
TMP = os.path.join(tempfile.mkdtemp(), 'tmp.png')

def literal(path, name):
    for n in ast.parse((BOT/path).read_text()).body:
        t = n.targets[0] if isinstance(n, ast.Assign) else getattr(n, 'target', None)
        if getattr(t, 'id', None) == name: return ast.literal_eval(n.value)
    raise KeyError(name)

# стадии и подписи берём прямо из функций бота
tree = ast.parse((BOT/'bot/handlers/game.py').read_text())
keep = [n for n in tree.body if (isinstance(n, ast.FunctionDef) and n.name.endswith('_stage') and n.name.startswith('_'))
        or (isinstance(n, ast.Assign) and str(getattr(n.targets[0], 'id', '')).endswith('_stage'))]
ns = {}
exec(compile(ast.Module(body=keep, type_ignores=[]), 'stages', 'exec'), ns)

clean = lambda s: re.sub(r'^[^А-Яа-яЁёA-Za-z«0-9]+', '', s).replace('*', '')

BOSS = [  # id, функция стадий, пул заданий, имя, когда, HP (из game/bosses.py), строка для карты
 ('worm','_worm_stage','worm','Никотиновый Червь','0–6 часов',45),
 ('rat','_rat_stage','rat','Голодная Крыса','6–12 часов',200),
 ('witch','_witch_stage','witch','Никотиновая Ведьма','12–24 часа',280),
 ('merchant','_merchant_stage','merchant','Торговец Иллюзиями','день 2',340),
 ('guardian72','_guardian72_stage','guardian_72','Страж Ломки','день 3',400),
 ('ghost','_ghost_stage','ghost','Призрак Привычки','дни 4–10',400),
 ('illusion','_illusion_stage','illusion','Иллюзия Удовольствия','дни 11–18',500),
 ('provocateur','_provocateur_stage','provocateur','Социальный Провокатор','дни 19–26',600),
 ('final','_final_stage','guardian','Смоукслеер','дни 27–30',800),
]
DEAD = {'illusion': ('illusion_hurt.png','Позолота осыпалась. Внутри ничего не было.'),
        'provocateur': ('provocateur_hurt.png','Кружка пуста, уговоры кончились.'),
        'final': ('final_victory.png','Под плащом оказалось пусто.')}

pools = literal('ai/claude_client.py', 'MOCK_QUESTS')
bosses, quests, files = [], {}, set()
for bid, fn, pool, name, when, hp in BOSS:
    stages = []
    for pct in range(100, -1, -1):
        f, cap = ns[fn](pct)
        if pct == 0 and bid in DEAD: f, cap = DEAD[bid]
        cap = clean(cap)
        if not stages or stages[-1][1] != f: stages.append([pct, f, cap])
        else: stages[-1][0] = pct            # нижняя граница стадии
    out = []
    for minpct, f, cap in stages:            # [мин. % HP, картинка, подпись]
        files.add(f); out.append([minpct, f.replace('.png', ''), cap])
    bosses.append({'id': bid, 'name': name, 'when': when, 'hp': hp, 'stages': out})
    quests[bid] = [{'t': q['title'], 'd': q['description'],
                    'dmg': max(q['damage'], 25) if bid == 'worm' else q['damage'], 'xp': q['xp']} for q in pools[pool]]

# картинки: у части есть значок генератора в правом нижнем углу, его отрезаем
img = APP/'img/b'; img.mkdir(parents=True, exist_ok=True)
for f in sorted(files):
    src = BOT/'assets'/f
    w = int(subprocess.check_output(['sips','-g','pixelWidth',str(src)]).split()[-1])
    size, off = w, None
    if f.startswith(('worm','rat','witch','guardian72','ghost')): size, off = round(w*.9), 1
    if f.startswith('merchant'): size, off = round(w*.85), round(w*.05)
    if f in ('witch_75.png','witch_50.png'): size, off = round(w*.82), round(w*.07)   # у этих белая рамка
    step = src
    if off:
        step = TMP
        subprocess.run(['sips','-c',str(size),str(size),'--cropOffset',str(off),str(off),str(src),'--out',step], check=True, capture_output=True)
    subprocess.run(['sips','-Z','640','-s','format','jpeg','-s','formatOptions','74',str(step),'--out',str(img/f.replace('.png','.jpg'))], check=True, capture_output=True)

# формулировки под вейп, айкос и снюс: берём функцию бота и храним только отличия
import importlib.util, sys
def module(path, name):
    spec = importlib.util.spec_from_file_location(name, BOT / path)
    m = importlib.util.module_from_spec(spec); sys.modules[name] = m; spec.loader.exec_module(m); return m
localize = module('ai/quest_variants.py', 'qv').localize
for bid, fn, pool_name, *_ in BOSS:
    for out_q, q in zip(quests[bid], pools[pool_name]):
        for habit in ('vape', 'iqos', 'snus'):
            v = localize(pool_name, q, habit)
            if (v['title'], v['description']) != (q['title'], q['description']):
                out_q.setdefault('v', {})[habit] = [v['title'], v['description']]

# восстановление тела: вехи и кадры героя из game/health.py
health = []
(APP/'img/h').mkdir(parents=True, exist_ok=True)
for m in module('game/health.py', 'bot_health').MILESTONES:
    name = m.img.replace('.png', '')
    subprocess.run(['sips','-Z','640','-s','format','jpeg','-s','formatOptions','76',str(BOT/'assets'/m.img),'--out',str(APP/'img/h'/(name+'.jpg'))], check=True, capture_output=True)
    health.append({'h': m.hours, 'img': name, 'title': m.title, 'fact': m.fact})

# экран героя: картинки по жизням, броня из логов стражей, награды
def jpg(src, out, size):
    subprocess.run(['sips','-Z',str(size),'-s','format','jpeg','-s','formatOptions','80',str(BOT/'assets'/src),'--out',str(APP/'img'/out)], check=True, capture_output=True)
(APP/'img/hero').mkdir(parents=True, exist_ok=True)
for cls in ('warrior','mage','ranger'):
    for n in (1,2,3): jpg(f'{cls}_{n}hp.png', f'hero/{cls}_{n}.jpg', 640)
lairs = next(n.value for n in ast.parse((BOT/'game/map_journey.py').read_text()).body
             if getattr(n.targets[0] if isinstance(n, ast.Assign) else getattr(n,'target',None), 'id', None) == 'LAIRS')
order = [b[0] for b in BOSS]
armor = []
for key, value in zip(lairs.keys, lairs.values):
    v = ast.literal_eval(value)
    jpg(v['armor_field'] + '.png', 'hero/' + v['armor_field'] + '.jpg', 400)
    armor.append({'boss': order.index(key.attr.lower()), 'img': v['armor_field'], 'name': clean(v['armor_name']), 'lore': v['armor_lore']})
awards = [{'id': c, 'name': n, 'xp': xp, 'text': t} for c, n, _icon, xp, t in literal('game/engine.py', 'ACHIEVEMENTS_DATA')]

# карта второй тропы (рамку пергамента отрезаем) и логова для карты и боя
subprocess.run(['sips','-c','896','900','--cropOffset','62','62',str(BOT/'assets/journey_map.png'),'--out',TMP], check=True, capture_output=True)
subprocess.run(['sips','-Z','900','-s','format','jpeg','-s','formatOptions','82',TMP,'--out',str(APP/'img/map_top.jpg')], check=True, capture_output=True)
(APP/'img/lair').mkdir(parents=True, exist_ok=True)
for name in ('ghost','illusion','provocateur'): jpg(f'lair_{name}.png', f'lair/{name}.jpg', 640)

head = '// Боссы, подписи и задания перенесены из Telegram-бота\n'
(APP/'data.js').write_text(head + 'window.BOSSES = ' + json.dumps(bosses, ensure_ascii=False) + ';\nwindow.QUESTS = ' + json.dumps(quests, ensure_ascii=False) + ';\nwindow.HEALTH = ' + json.dumps(health, ensure_ascii=False) + ';\nwindow.ARMOR = ' + json.dumps(armor, ensure_ascii=False) + ';\nwindow.AWARDS = ' + json.dumps(awards, ensure_ascii=False) + ';\n')
for b in bosses: print(b['id'], [(s[0], s[1]) for s in b['stages']])
print(len(files), 'images')
