'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const transcript = [
  "oops",
  "2",
  "demo",
  "User-demo-42",
  "6",
  "manager",
  "6",
  "editor",
  "7",
  "manager",
  "6",
  "editor",
  "12",
  "editor",
  "Навчальний файл",
  "write",
  "11",
  "Навчальний файл",
  "Текст редактора",
  "14",
  "3",
  "0"
];
const expected = [
  "Невідомий пункт меню.",
  "DSD:",
  "Сеансове право активовано.",
  "Дані оновлено.",
  "SSD блокує призначення Аудитора Адміністратору",
  "Сеанс завершено."
];

test('CLI: вхід, дозволена дія, відмова, демонстрація та вихід', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'storage-cli-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const cli = spawnSync(process.execPath, ['src/cli.js'], {
    env: { ...process.env, LAB_DATA_DIR: directory },
    input: transcript.join('\n') + '\n',
    encoding: 'utf8',
    cwd: path.join(__dirname, '..'),
    timeout: 10000,
  });
  assert.ifError(cli.error);
  assert.equal(cli.status, 0, cli.stderr);
  for (const fragment of expected) assert.ok(cli.stdout.includes(fragment), cli.stdout);
  assert.doesNotMatch(cli.stdout, /User-demo-42|Admin-demo-42/);
  if (process.env.LAB_SHOW_TRANSCRIPT === '1') {
    // Окремий прогін виводить незмінений фактичний текст оболонки.
    process.stdout.write(cli.stdout);
  }
});
