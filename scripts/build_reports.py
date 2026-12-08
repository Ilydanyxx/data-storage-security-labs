#!/usr/bin/env python3
"""Створює три локальні звіти DOCX із чинних вихідних файлів і протоколів."""
import argparse
import re
from getpass import getpass
from pathlib import Path

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.opc.constants import RELATIONSHIP_TYPE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[1]
LABS = [
    {
        'folder': 'lab-01-dac',
        'topic': 'Реалізація дискреційного механізму управління доступом',
        'variant': 'Варіант 5. Модель дискреційного ядра безпеки.',
        'goal': 'Реалізувати дискреційний контроль доступу та дослідити, як наявні у суб’єкта повноваження впливають на рішення щодо запитів від його імені.',
        'task': 'Розробити оболонку з реєстрацією, авторизацією, операціями над віртуальними об’єктами, делегуванням прав, адміністративним керуванням і аудитом.',
        'problem': 'Матрицю доступу подано як списки ACL. Запис містить UUID джерела, UUID отримувача та право. Під час відкликання потрібно визначити, які залежні надання втратили опору. Функція resolveAcl починає з прав власника та адміністратора і додає надання, забезпечені чинним правом та дозволом delegate. Після відкликання prune видаляє надання без правомірного ланцюга.',
        'purpose': 'Оболонка дає змогу перевірити дискреційну політику над вигаданими записами. Демонстрація порівнює рішення щодо запитів користувача й умовного процесу з однаковим UUID суб’єкта.',
        'functions': 'Власник створює, читає, редагує й видаляє об’єкт. Власник або адміністратор призначає та відкликає права. Суб’єкт з delegate може передати лише право, яким володіє. Монітор перевіряє ACL перед кожною операцією. Адміністратор також блокує облікові записи й керує аудитом.',
        'guide': 'Увійдіть як demo, прочитайте «Навчальний запис» і спробуйте його відредагувати. Створіть власний об’єкт, зареєструйте іншого користувача та надайте йому read і delegate. Перевірте передавання і відкликання прав. Виберіть «Демонстрація моделі DAC».',
        'console': ['Вигаданий запис DAC', 'ACL не надає потрібного права.',
                    'Запит процесу з тим самим UUID на читання'],
        'conclusion': 'Власники гнучко керують доступом до своїх об’єктів. Походження надань дозволило каскадно відкликати залежні права, зберігши незалежні. Ціна такої гнучкості — облік ланцюгів і спільне рішення монітора для запитів, які надходять від того самого суб’єкта.',
    },
    {
        'folder': 'lab-02-mac',
        'topic': 'Реалізація мандатного механізму управління доступом',
        'variant': 'Варіант 1. Класична модель Белла–ЛаПадули.',
        'goal': 'Реалізувати мандатний захист конфіденційності, окремо перевірити читання, запис і створення процесів та відтворити блокування потоку на нижчий рівень.',
        'task': 'Розробити оболонку з реєстрацією, мітками секретності об’єктів, допуском суб’єктів, керуванням процесами та журналом аудиту.',
        'problem': 'Допуски та мітки мають спільний порядок від 0 «Відкритий» до 3 «Цілком таємний». Між ними розташовані 1 «Конфіденційний» і 2 «Таємний». Правило No Read Up вимагає, щоб активний рівень був щонайменше рівним мітці цілі. No Write Down вимагає, щоб мітка цілі була щонайменше рівною активному рівню.',
        'purpose': 'Оболонка дає змогу побачити рішення мандатного монітора за різних допусків та перевірити придатність рівня й цілі навчального процесу.',
        'functions': 'Адміністратор змінює допуски й підвищує мітки. Рівень процесу та мітка цільового об’єкта перевіряються щодо допуску окремо. Створений процес обмежено вибраною ціллю, а зміни допуску завершують старий сеанс. Додатковий захист спільного термінала вимагає, щоб запис через процес також відповідав допуску сеансу. Обмеження створення процесів і захист спільного термінала є правилами цієї оболонки.',
        'guide': 'Під demo прочитайте «Відкриту довідку». Для прямого читання залиште поле процесу порожнім. Спробуйте читати «Таємну довідку» та створити процес рівня 1. Під admin надайте користувачу demo допуск 2. Після повторного входу створіть процес рівня 2 і виконайте читання за його UUID.',
        'console': ['Навчальний відкритий запис', 'No Read Up:',
                    'Таємний суб’єкт записує у відкритий об’єкт'],
        'conclusion': 'Мітки дозволяють централізовано блокувати потік до нижчої секретності. Синтетичний запис із рівня 2 на рівень 0 відхилено, хоча DAC допускає запис за наявності права. Ціна централізації — супровід міток і жорсткі обмеження для роботи між рівнями. Оболонка моделює лише потоки через її команди.',
    },
    {
        'folder': 'lab-03-rbac',
        'topic': 'Реалізація рольового механізму управління доступом',
        'variant': 'Варіант 1. Базова модель рольового розмежування доступу з обмеженнями SSD і DSD.',
        'goal': 'Реалізувати керування правами через ролі, навчитися розділяти сталі призначення і сеансові повноваження та перевірити взаємовиключення ролей.',
        'task': 'Розробити оболонку з віртуальними файлами, призначенням ролей, керуванням сеансами, постійними й тимчасовими правами та аудитом.',
        'problem': 'У політиці окремо зберігаються ролі користувача, права ролі й погодження сеансових дозволів. Сеанс зберігає активні ролі й UUID активованих погоджень. Монітор звіряє їх із поточними призначеннями та політикою, тому відкликання погодження одразу зупиняє доступ.',
        'purpose': 'Оболонка відтворює роботу п’яти ролей і дозволяє перевірити, як активна роль впливає на доступ до конкретного файла.',
        'functions': 'Ролі Адміністратор, Менеджер, Редактор, Користувач і Аудитор мають окремі коди. SSD забороняє призначити Адміністратора й Аудитора одному суб’єкту. DSD забороняє одночасну активацію Менеджера й Редактора в сеансі. Тимчасове право потребує активної ролі та чинного погодження на точну пару «операція і файл».',
        'guide': 'Увійдіть як demo та активуйте user для читання «Навчального файла». Активуйте manager і спробуйте активувати editor. Деактивуйте manager, активуйте editor та погоджене право write для «Навчального файла». Запишіть текст. Для адміністративних команд увійдіть як admin та активуйте admin.',
        'console': ['DSD: Менеджер', 'Сеансове право активовано.', 'Дані оновлено.'],
        'conclusion': 'RBAC дозволяє централізовано повторно використовувати права за службовими функціями, що скорочує пооб’єктні призначення порівняно з DAC. Порівняно з MAC, службові ролі можуть виражати обов’язки, які не зводяться до порядку секретності. Політика потребує супроводу складу ролей, дозволів і конфліктів.',
    },
]


def element(name, **attributes):
    node = OxmlElement(f'w:{name}')
    for key, value in attributes.items():
        node.set(qn(f'w:{key}'), str(value))
    return node


def style_font(style, name, size, bold=False):
    style.font.name = name
    style.font.size = Pt(size)
    style.font.bold = bold
    style.font.italic = False
    style.font.color.rgb = RGBColor(0, 0, 0)
    fonts = style.element.get_or_add_rPr().get_or_add_rFonts()
    for key in list(fonts.attrib):
        del fonts.attrib[key]
    for script in ('ascii', 'hAnsi', 'eastAsia', 'cs'):
        fonts.set(qn(f'w:{script}'), name)


def setup(doc):
    section = doc.sections[0]
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = section.bottom_margin = Cm(2)
    section.left_margin = section.right_margin = Cm(2)
    section.different_first_page_header_footer = True
    section.footer_distance = Cm(1)
    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    footer.paragraph_format.first_line_indent = Cm(0)
    page_field = element('fldSimple', instr='PAGE')
    page_run = element('r')
    page_number = element('t')
    page_number.text = '2'
    page_run.append(page_number)
    page_field.append(page_run)
    footer._p.append(page_field)

    normal = doc.styles['Normal']
    style_font(normal, 'Times New Roman', 14)
    fmt = normal.paragraph_format
    fmt.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    fmt.first_line_indent = Cm(1.25)
    fmt.line_spacing = 1.5
    fmt.space_after = Pt(4)
    for name in ('Title', 'Heading 1', 'Heading 2'):
        style = doc.styles[name]
        style_font(style, 'Times New Roman', 14, True)
        style.paragraph_format.first_line_indent = Cm(0)
        style.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
        style.paragraph_format.space_before = Pt(10)
        style.paragraph_format.space_after = Pt(4)
        style.paragraph_format.keep_with_next = True
        border = style.element.find('.//' + qn('w:pBdr'))
        if border is not None:
            border.getparent().remove(border)
    code = doc.styles.add_style('Лістинг', WD_STYLE_TYPE.PARAGRAPH)
    style_font(code, 'Courier New', 9)
    fmt = code.paragraph_format
    fmt.alignment = WD_ALIGN_PARAGRAPH.LEFT
    fmt.first_line_indent = Cm(0)
    fmt.line_spacing = Pt(11)
    fmt.space_after = Pt(0)
    fmt.space_before = Pt(0)
    fmt.widow_control = False


def cover(doc, index, info, student, group):
    def line(text, centered=True, before=0, style=None):
        p = doc.add_paragraph(text, style)
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER if centered else WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.first_line_indent = Cm(0)
        p.paragraph_format.space_before = Pt(before)
        if not centered:
            p.paragraph_format.left_indent = Cm(8.5)

    line('Державний торговельно-економічний університет')
    line(f'Лабораторна робота № {index}', before=96, style='Title')
    line(info['topic'])
    line('з дисципліни «Адміністрування та захист сховищ даних»')
    line(f'Виконав студент групи {group}', centered=False, before=60)
    line(student, centered=False)
    line('Спеціальність «Інженерія програмного забезпечення»', centered=False)
    doc.add_page_break()


def add_section(doc, heading, body):
    doc.add_heading(heading, level=1)
    doc.add_paragraph(body)


def add_link(doc, url, title):
    paragraph = doc.add_paragraph()
    link = element('hyperlink')
    link.set(qn('r:id'), paragraph.part.relate_to(url, RELATIONSHIP_TYPE.HYPERLINK, is_external=True))
    run = element('r')
    properties = element('rPr')
    properties.append(element('color', val='000000'))
    properties.append(element('u', val='single'))
    run.append(properties)
    text = element('t')
    text.text = title
    run.append(text)
    link.append(run)
    paragraph._p.append(link)


def table(doc, headings, rows, widths):
    result = doc.add_table(rows=0, cols=len(headings))
    result.autofit = False
    for column, width in zip(result.columns, widths):
        column.width = Cm(width)
    props = result._tbl.tblPr
    borders = element('tblBorders')
    for edge in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        borders.append(element(edge, val='single', sz=5, color='D9D9D9'))
    props.append(borders)
    margins = element('tblCellMar')
    for edge in ('top', 'left', 'bottom', 'right'):
        margins.append(element(edge, w=85, type='dxa'))
    props.append(margins)
    for index, values in enumerate([headings, *rows]):
        row = result.add_row()
        row._tr.get_or_add_trPr().append(element('cantSplit'))
        if index == 0:
            row._tr.get_or_add_trPr().append(element('tblHeader'))
        for position, (cell, value, width) in enumerate(zip(row.cells, values, widths)):
            cell.width = Cm(width)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            if index == 0:
                cell._tc.get_or_add_tcPr().append(element('shd', fill='F2F2F2'))
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT if position == 0 else WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.first_line_indent = Cm(0)
            p.paragraph_format.line_spacing = 1.12
            p.paragraph_format.space_after = Pt(0)
            run = p.add_run(value)
            run.font.size = Pt(12)
            run.bold = index == 0


def read_results(folder):
    log = (folder / 'test-results.txt').read_text(encoding='utf-8')
    main, smoke = log.split('$ LAB_SHOW_TRANSCRIPT=', 1)
    counts = dict(re.findall(r'^# (tests|pass|fail) (\d+)$', main, re.M))
    rows = [(name, 'Пройдено') for name in re.findall(r'^ok \d+ - (.+)$', main, re.M)]
    smoke_counts = dict(re.findall(r'^# (tests|pass|fail) (\d+)$', smoke, re.M))
    if int(counts['tests']) != len(rows) or counts['fail'] != '0' or smoke_counts['pass'] != '1':
        raise ValueError(f'Некоректний протокол у {folder.name}')
    return main.splitlines()[1], counts, rows, smoke.splitlines()


def add_listing(doc, folder):
    doc.add_heading('Додаток А Повний лістинг програми і тестів', level=1)
    sources = [folder / 'package.json', *sorted((folder / 'src').glob('*.js')),
               *sorted((folder / 'tests').glob('*'))]
    for source in sources:
        doc.add_heading(source.relative_to(folder).as_posix(), level=2)
        for line in source.read_text(encoding='utf-8').splitlines():
            doc.add_paragraph(line, style='Лістинг')


def build(index, info, student, group, repo):
    folder = ROOT / info['folder']
    node, counts, rows, smoke = read_results(folder)
    doc = Document()
    doc.core_properties.author = student
    doc.core_properties.title = f'Лабораторна робота {index} {info["topic"]}'
    setup(doc)
    cover(doc, index, info, student, group)
    add_section(doc, 'Тема роботи', info['topic'] + '.')
    add_section(doc, 'Мета роботи', info['goal'])
    add_section(doc, 'Постановка завдання та номер варіанта', f'{info["variant"]} {info["task"]}')
    add_section(doc, 'Проблеми програмної реалізації моделі', info['problem'])
    add_section(doc, 'Обґрунтування вибору середовища програмування',
                'Node.js підтримує інтерактивне введення через readline, обробку файлів через fs, '
                'криптографічні функції через crypto та автоматизовані тести через node:test. '
                'JavaScript зручно використовувати для обробки структур JSON. Visual Studio Code '
                'підходить для редагування проєкту й запуску команд у вбудованому терміналі macOS.')
    add_section(doc, 'Специфікація програмного продукту',
                'cli.js формує меню українською мовою. core.js реалізує автентифікацію, '
                'адміністративні перевірки, сховище й аудит. model.js містить політику '
                'доступу. Ідентифікатори користувачів і об’єктів генерує randomUUID.')
    add_section(doc, 'Призначення розробки', info['purpose'])
    add_section(doc, 'Вимоги до програмного продукту',
                'Команди мають перевіряти введення та права до зміни стану. Паролі '
                'зберігаються як scrypt-хеші з індивідуальними солями. Аудит записує '
                'час UTC, UUID суб’єкта й цілі, операцію та результат за вибраним режимом.')
    add_section(doc, 'Вимоги до функціональних характеристик', info['functions'])
    add_section(doc, 'Умови експлуатації',
                'Потрібні Node.js 20 або новіший, npm і термінал з UTF-8. Каталог даних '
                'має бути доступним для запису. Програма працює локально з вигаданими даними. '
                'Сеанс завершується після виходу або закриття оболонки.')
    add_section(doc, 'Вимоги до інформаційної та програмної сумісності',
                'Стан, політика та аудит зберігаються у state.json у кодуванні UTF-8. '
                'Зміни під блокуванням публікуються заміною файла. Тести використовують '
                'окремі тимчасові каталоги. Роботу перевірено на macOS з ARM64.')
    source_bytes = sum(item.stat().st_size for item in (folder / 'src').glob('*.js'))
    add_section(doc, 'Техніко-економічні показники програми',
                f'Розмір файлів у src становить {source_bytes} байтів. Платні залежності, '
                'окремий сервер і база даних не потрібні. Використання пам’яті залежить '
                'від розміру стану й журналу, які завантажуються для кожної команди. '
                'Для супроводу політика винесена в model.js та перевіряється через npm test.')
    add_section(doc, 'Керівництво користувача',
                'Відкрийте каталог ' + folder.name + ' і виконайте npm start. '
                'Демонстраційні пари для входу наведено в README. ' + info['guide'])
    doc.add_heading('Тестування програми', level=1)
    doc.add_paragraph(f'У терміналі виконано npm test із Node.js {node}. '
                      f'Пройдено {counts["pass"]} із {counts["tests"]} тестів. '
                      'Окремий повторний прогін сценарію меню також пройдено. '
                      'Повний вивід збережено в test-results.txt.')
    table(doc, ('Автоматизована перевірка', 'Результат'), rows, (13.7, 3.3))
    console_label = doc.add_paragraph('Фрагменти фактичного виводу консолі')
    console_label.paragraph_format.space_before = Pt(7)
    console_label.paragraph_format.keep_with_next = True
    for fragment in info['console']:
        actual = next(line[2:] for line in smoke if line.startswith('# ') and fragment in line)
        doc.add_paragraph(actual, style='Лістинг')
    doc.add_heading('Вихідний код у GitHub', level=1)
    if repo:
        add_link(doc, f'{repo}/tree/main/{folder.name}', f'Вихідний код {folder.name}')
    else:
        doc.add_paragraph('Вихідний код підготовлено у локальному репозиторії. '
                          'Посилання на каталог додається після публікації.')
    add_section(doc, 'Висновок', info['conclusion'])
    add_listing(doc, folder)
    output = ROOT / 'reports' / f'Лабораторна_робота_{index}.docx'
    output.parent.mkdir(exist_ok=True)
    doc.save(output)
    print(output.relative_to(ROOT))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--student', help='ПІБ для титульної сторінки')
    parser.add_argument('--group', help='Група для титульної сторінки')
    parser.add_argument('--github-repo', help='Фактична адреса опублікованого репозиторію')
    args = parser.parse_args()
    student = (args.student or getpass('ПІБ студента: ')).strip()
    group = (args.group or input('Група: ')).strip()
    if not student or not group:
        parser.error('Для титульної сторінки потрібно ввести ПІБ і групу.')
    repo = args.github_repo.rstrip('/') if args.github_repo else ''
    if repo and not re.fullmatch(r'https://github\.com/[\w.-]+/[\w.-]+', repo):
        parser.error('Введіть адресу репозиторію у форматі https://github.com/owner/repository.')
    for index, info in enumerate(LABS, 1):
        build(index, info, student, group, repo)


if __name__ == '__main__':
    main()
