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

head = '// Боссы, подписи и задания перенесены из Telegram-бота\n'
(APP/'data.js').write_text(head + 'window.BOSSES = ' + json.dumps(bosses, ensure_ascii=False) + ';\nwindow.QUESTS = ' + json.dumps(quests, ensure_ascii=False) + ';\n')
for b in bosses: print(b['id'], [(s[0], s[1]) for s in b['stages']])
print(len(files), 'images')
