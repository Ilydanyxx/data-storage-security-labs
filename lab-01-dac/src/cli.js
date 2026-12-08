'use strict';

const path = require('node:path');
const { Writable } = require('node:stream');
const readline = require('node:readline');
const { createEngine, InputError } = require('./core');
const model = require('./model');

const prompts = {
  login: 'Логін', password: 'Пароль', name: 'Назва об’єкта', text: 'Вміст',
  object: 'UUID або назва об’єкта', user: 'UUID або логін користувача',
  enabled: 'Активний (так/ні)', mode: 'Режим (all/success/failure)',
  filter: 'Фільтр (all/success/failure, Enter для всіх)',
  right: 'Право (read/write/delete/delegate)',
  level: 'Рівень (0 Відкритий, 1 Конфіденційний, 2 Таємний, 3 Цілком таємний)',
  process: 'UUID процесу (Enter для прямої операції)',
  role: 'Роль (admin/manager/editor/user/auditor)',
  sessionRight: 'Право (read/write)',
};

async function main() {
  const engine = createEngine(model, process.env.LAB_DATA_DIR
    || path.join(__dirname, '..', 'data'));
  let masked = false;
  const display = new Writable({
    write(chunk, encoding, done) {
      if (masked) done();
      else process.stdout.write(chunk, encoding, done);
    },
  });
  const terminal = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  if (terminal) display.columns = process.stdout.columns;
  const lineReader = readline.createInterface({ input: process.stdin, output: display, terminal });
  const lines = lineReader[Symbol.asyncIterator]();

  async function ask(prompt, hide = false) {
    masked = hide;
    process.stdout.write(terminal ? `${prompt}: ` : `${prompt}:\n`);
    const line = await lines.next();
    masked = false;
    if (hide && terminal) process.stdout.write('\n');
    return line.done ? null : line.value;
  }

  console.log(model.title);
  try {
    while (true) {
      let menu;
      try {
        menu = engine.menu();
      } catch (error) {
        if (!(error instanceof InputError)) throw error;
        console.error(error.message);
        break;
      }
      console.log('\n0. Вийти з програми');
      menu.forEach(([, command], index) => console.log(`${index + 1}. ${command.title}`));
      const choice = await ask('Оберіть пункт');
      if (choice === null || choice.trim() === '0') break;
      const selected = /^\d+$/.test(choice.trim()) && menu[Number(choice) - 1];
      if (!selected) {
        console.log('Невідомий пункт меню.');
        continue;
      }
      const [operation, command] = selected;
      const args = {};
      for (const field of command.fields ?? []) {
        const answer = await ask(prompts[field], field === 'password');
        if (answer === null) return;
        args[field] = field === 'password' || field === 'text' ? answer : answer.trim();
      }
      try {
        const result = engine.execute(operation, args);
        console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
      } catch (error) {
        if (!(error instanceof InputError)) throw error;
        console.log(error.message);
      }
    }
  } finally {
    lineReader.close();
  }
}

main().catch(error => {
  console.error(`Помилка роботи зі сховищем (${error.code ?? error.name}).`);
  process.exitCode = 1;
});
