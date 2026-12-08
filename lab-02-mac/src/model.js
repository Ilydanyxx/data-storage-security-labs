'use strict';

const { randomUUID } = require('node:crypto');
const {
  requireInput, permit, findUser, addObject, findObject, content,
} = require('./core');

const levels = ['Відкритий', 'Конфіденційний', 'Таємний', 'Цілком таємний'];

function levelOf(value) {
  requireInput(typeof value === 'string' && /^[0-3]$/.test(value), 'Введіть рівень від 0 до 3.');
  return Number(value);
}

function summary(object) {
  return { id: object.id, name: object.name, level: levels[object.level] };
}

function noReadUp(subject, object) {
  return subject >= object;
}

function noWriteDown(subject, object) {
  return subject <= object;
}

function target({ state, args, event }) {
  const object = findObject(state, args.object);
  event.objectId = object.id;
  return object;
}

function check(context, operation) {
  const { user, next, args } = context;
  const object = target(context);
  const process = args.process && next.session.processes.find(item => item.id === args.process);
  if (args.process) {
    requireInput(process, 'Процес цього сеансу не знайдено.');
    permit(process.objectId === object.id && process.level <= user.clearance
      && object.level <= user.clearance, 'Процес не відповідає цілі або чинному допуску.');
  }
  const activeLevel = process ? process.level : user.clearance;
  if (operation === 'read') {
    permit(noReadUp(activeLevel, object.level), 'No Read Up: читання вище активного рівня заборонено.');
  } else {
    // Один термінал приймає ввід для всіх процесів сеансу.
    permit(noWriteDown(activeLevel, object.level),
      'No Write Down: запис нижче активного рівня заборонено.');
    permit(noWriteDown(user.clearance, object.level),
      'Правило оболонки: запис нижче допуску сеансу заборонено.');
  }
  return object;
}

module.exports = {
  title: 'Лабораторна робота 2 · Модель Белла–ЛаПадули',
  userFields: admin => ({ admin, clearance: admin ? 3 : 0 }),
  isAdmin: user => user.admin,
  sessionFields: () => ({ processes: [] }),
  seed(state) {
    addObject(state, 'Відкрита довідка', 'Навчальний відкритий запис', { level: 0 });
    addObject(state, 'Таємна довідка', 'Вигаданий таємний запис', { level: 2 });
  },
  commands: {
    clearance: { title: 'Призначити допуск користувачу', admin: true, fields: ['user', 'level'],
      run({ state, args, event }) {
        const user = findUser(state, args.user);
        event.objectId = user.id;
        const level = levelOf(args.level);
        // Зміна допуску завершує попередній сеанс разом із його процесами.
        user.clearance = level;
        user.sessionRevision = (user.sessionRevision ?? 0) + 1;
        return { id: user.id, clearance: levels[user.clearance] };
      } },
    create: { title: 'Створити об’єкт', fields: ['name', 'text', 'level'],
      run({ state, user, args, event }) {
        const level = levelOf(args.level);
        permit(noWriteDown(user.clearance, level),
          'No Write Down: створення об’єкта з вмістом нижче допуску заборонено.');
        const object = addObject(state, args.name, args.text, { level });
        event.objectId = object.id;
        return summary(object);
      } },
    classify: { title: 'Підвищити секретність об’єкта', admin: true, fields: ['object', 'level'],
      run(context) {
        const object = target(context);
        const level = levelOf(context.args.level);
        permit(level >= object.level, 'Зниження секретності об’єкта заборонено.');
        object.level = level;
        return summary(object);
      } },
    inventory: { title: 'Адміністративний список міток', admin: true, run({ state }) {
      return state.objects.map(({ id, level }) => ({ id, level: levels[level] }));
    } },
    list: { title: 'Доступні об’єкти', run({ state, user }) {
      return state.objects.filter(object => noReadUp(user.clearance, object.level)).map(summary);
    } },
    read: { title: 'Читати дані', fields: ['object', 'process'], run(context) {
      return check(context, 'read').text;
    } },
    write: { title: 'Редагувати дані', fields: ['object', 'process', 'text'], run(context) {
      check(context, 'write').text = content(context.args.text);
      return 'Дані оновлено.';
    } },
    startProcess: { title: 'Створити навчальний процес', fields: ['level', 'object'], run(context) {
      const { user, next, args } = context;
      const level = levelOf(args.level);
      const object = target(context);
      permit(level <= user.clearance, 'Рівень процесу перевищує допуск суб’єкта.');
      permit(object.level <= user.clearance, 'Мітка цільового об’єкта перевищує допуск суб’єкта.');
      const process = { id: randomUUID(), level, objectId: object.id };
      next.session.processes.push(process);
      return process;
    } },
    processes: { title: 'Процеси поточного сеансу', run({ next }) {
      return next.session.processes;
    } },
    stopProcess: { title: 'Завершити навчальний процес', fields: ['process'],
      run({ next, args, event }) {
        const { processes } = next.session;
        requireInput(processes.some(item => item.id === args.process), 'Процес не знайдено.');
        event.objectId = args.process;
        next.session.processes = processes.filter(item => item.id !== args.process);
        return 'Процес завершено.';
      } },
    demo: { title: 'Демонстрація моделі MAC', run() {
      return {
        'Таємний суб’єкт читає таємний об’єкт': noReadUp(2, 2),
        'Таємний суб’єкт записує у відкритий об’єкт': noWriteDown(2, 0),
        'Відкритий суб’єкт читає таємний об’єкт': noReadUp(0, 2),
      };
    } },
  },
};
