# Комплект матеріалів для здачі

1. Три звіти Word з повними лістингами. Візьміть `reports/Лабораторна_робота_1.docx`, `reports/Лабораторна_робота_2.docx` та `reports/Лабораторна_робота_3.docx`. Для друкованої здачі роздрукуйте ці самі документи разом із додатками.
2. Посилання на репозиторій GitHub і по одному посиланню на каталоги `lab-01-dac`, `lab-02-mac` та `lab-03-rbac` після публікації.
3. Три файли `test-results.txt` із каталогів лабораторних. Вони вже входять до локального репозиторію.
4. `COMPLIANCE.md` як таблиця відповідності реалізації та тестів методичним вимогам.

`DEFENSE.md` призначено для підготовки до усного захисту. У `README.md` наведено запуск, а README кожної лабораторної містить демонстраційні облікові дані та приклади.

## Публікація репозиторію

GitHub CLI відсутній у середовищі виконання. Відкрийте наявний GitHub Desktop, додайте локальний каталог `data-storage-security-labs` через **File → Add Local Repository**, увійдіть у свій обліковий запис через GitHub Desktop і виберіть **Publish repository**. Вкажіть назву `data-storage-security-labs` і опис нижче. Для відкритого доступу викладача зніміть **Keep this code private**. Для приватного репозиторію надайте викладачеві доступ у GitHub.

> Laboratory works on Data Storage Administration and Security — DAC, MAC and RBAC access control models.

Альтернативний шлях після встановлення GitHub CLI і входу через браузер:

```sh
gh auth login --web --hostname github.com --git-protocol https
gh auth status
gh repo create data-storage-security-labs --public --source=. --remote=origin --push \
  --description "Laboratory works on Data Storage Administration and Security — DAC, MAC and RBAC access control models."
gh repo view --json url,defaultBranchRef
```

Відкрийте репозиторій та кожен із трьох каталогів і перевірте, що гілка `main` доступна викладачеві. Скопіюйте фактичну адресу репозиторію. Розділи звітів про GitHub поки позначають, що адреси додаються після публікації. Щоб оновити їх після перевірки, виконайте команду нижче з Python, де доступний `python-docx`. Введіть ПІБ та групу для титульних сторінок.

```sh
python3 scripts/build_reports.py --github-repo "$REPO_URL"
```

Перед командою задайте `REPO_URL` як фактичну адресу опублікованого репозиторію. `reports/` виключено з Git. Надсилайте звіти викладачеві окремо від репозиторію з кодом.

## Склад проєкту

| Розташування | Файли |
| --- | --- |
| Корінь репозиторію | `.gitignore`, `README.md`, `SUBMISSION.md`, `DEFENSE.md`, `COMPLIANCE.md` |
| Кожен із трьох каталогів лабораторних | `package.json`, `README.md`, `test-results.txt`, `data/.gitkeep`, `src/cli.js`, `src/core.js`, `src/model.js`, `tests/cli.test.js`, `tests/common.test.js`, `tests/model.test.js`, `tests/helpers.cjs` |
| `scripts/` | `check.sh`, `sync-shell.sh`, `build_reports.py` |
| `reports/` | `Лабораторна_робота_1.docx`, `Лабораторна_робота_2.docx`, `Лабораторна_робота_3.docx` |
