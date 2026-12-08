'use strict';

const { randomUUID } = require('node:crypto');

const {
  requireInput, permit, findUser, addObject, findObject, content,
} = require('./core');

const roles = {
  admin: 'Адміністратор', manager: 'Менеджер', editor: 'Редактор',
  user: 'Користувач', auditor: 'Аудитор',
};
const ssd = ['admin', 'auditor'];
const dsd = ['manager', 'editor'];

function conflict(pair, assigned, role) {
  return pair.includes(role) && pair.some(item => item !== role && assigned.includes(item));
}

function activeRoles(user, session) {
  return session.active.filter(role => user.roles.includes(role));
}

function validRole(role) {
  requireInput(Object.hasOwn(roles, role), 'Невідома роль.');
  return role;
}

function validRight(right) {
  requireInput(['read', 'write'].includes(right), 'Введіть read або write.');
  return right;
}

function summary(object) {
  return { id: object.id, name: object.name };
}

function target({ state, args, event }) {
  const object = findObject(state, args.object);
  event.objectId = object.id;
  return object;
}

function matching(right, objectId, role) {
  return permission => permission.right === right && permission.objectId === objectId
    && permission.role === role;
}

// Сеансовий дозвіл діє, поки активна роль і чинне погодження адміністратора.
function allowed(state, user, session, objectId, right) {
  return activeRoles(user, session).some(role => {
    const matches = matching(right, objectId, role);
    const offer = state.offers.find(matches);
    return state.permissions.some(matches) || Boolean(offer
      && session.temporary.some(item => item.objectId === objectId && item.offerId === offer.id));
  });
}

function check(context, right) {
  const object = target(context);
  const { state, user, next } = context;
  permit(allowed(state, user, next.session, object.id, right),
    'Активні ролі й сеансові дозволи не надають цього права.');
  return object;
}

function changeRole({ state, args, event, user }, assignment) {
  const targetUser = findUser(state, args.user);
  const role = validRole(args.role);
  event.objectId = targetUser.id;
  if (assignment) {
    permit(!conflict(ssd, targetUser.roles, role), 'SSD: Адміністратор і Аудитор несумісні.');
    if (!targetUser.roles.includes(role)) targetUser.roles.push(role);
  } else {
    permit(targetUser.id !== user.id || role !== 'admin',
      'Поточний адміністратор має залишити собі адміністративну роль.');
    if (targetUser.roles.includes(role)) {
      targetUser.roles = targetUser.roles.filter(item => item !== role);
      targetUser.sessionRevision = (targetUser.sessionRevision ?? 0) + 1;
    }
  }
  return targetUser.roles;
}

function policy(context, collection, add) {
  const object = target(context);
  const { state, args } = context;
  const role = validRole(args.role);
  const right = validRight(args.sessionRight);
  const matches = matching(right, object.id, role);
  if (!add) {
    state[collection] = state[collection].filter(item => !matches(item));
    return 'Дозвіл відкликано.';
  }
  if (!state[collection].some(matches)) {
    const permission = { role, right, objectId: object.id };
    if (collection === 'offers') permission.id = randomUUID();
    state[collection].push(permission);
  }
  return 'Дозвіл налаштовано.';
}

module.exports = {
  title: 'Лабораторна робота 3 · Рольове розмежування доступу',
  initial: { permissions: [], offers: [] },
  userFields: admin => ({ roles: [admin ? 'admin' : 'user'] }),
  sessionFields: () => ({ active: [], temporary: [] }),
  isAdmin: (user, session) => activeRoles(user, session).includes('admin'),
  canReview: (user, session) => activeRoles(user, session).includes('auditor'),
  seed(state, _admin, demo) {
    demo.roles.push('manager', 'editor');
    const object = addObject(state, 'Навчальний файл', 'Вигаданий запис RBAC', {});
    state.permissions.push({ role: 'user', right: 'read', objectId: object.id });
    state.offers.push({ id: randomUUID(),
      role: 'editor', right: 'write', objectId: object.id });
  },
  commands: {
    roles: { title: 'Каталог ролей', run() { return roles; } },
    assign: { title: 'Призначити постійну роль', admin: true, fields: ['user', 'role'],
      run: context => changeRole(context, true) },
    unassign: { title: 'Відкликати постійну роль', admin: true, fields: ['user', 'role'],
      run: context => changeRole(context, false) },
    activate: { title: 'Активувати роль у сеансі', fields: ['role'], run({ user, next, args }) {
      const role = validRole(args.role);
      const active = activeRoles(user, next.session);
      permit(user.roles.includes(role), 'Роль не призначено користувачу.');
      permit(!conflict(dsd, active, role), 'DSD: Менеджер і Редактор несумісні в одному сеансі.');
      next.session.active = active.includes(role) ? active : [...active, role];
      return next.session.active;
    } },
    deactivate: { title: 'Деактивувати роль у сеансі', fields: ['role'], run({ next, args }) {
      const role = validRole(args.role);
      next.session.active = next.session.active.filter(item => item !== role);
      next.session.temporary = next.session.temporary.filter(item => item.role !== role);
      return next.session.active;
    } },
    create: { title: 'Створити віртуальний файл', fields: ['name', 'text'],
      run({ state, args, user, next, event }) {
        const role = activeRoles(user, next.session).find(item => ['admin', 'editor'].includes(item));
        permit(role, 'Для створення файла активуйте роль Адміністратор або Редактор.');
        const object = addObject(state, args.name, args.text, {});
        event.objectId = object.id;
        // Створення редактором не змінює права інших користувачів цієї ролі.
        return summary(object);
      } },
    inventory: { title: 'Керувати файлами та переглянути дозволи', admin: true, run({ state }) {
      return {
        objects: state.objects.map(summary),
        permissions: state.permissions,
        sessionOffers: state.offers,
      };
    } },
    delete: { title: 'Видалити віртуальний файл', admin: true, fields: ['object'], run(context) {
      const object = target(context);
      const { state } = context;
      state.objects = state.objects.filter(item => item.id !== object.id);
      state.permissions = state.permissions.filter(item => item.objectId !== object.id);
      state.offers = state.offers.filter(item => item.objectId !== object.id);
      return 'Файл видалено.';
    } },
    list: { title: 'Доступні об’єкти', run({ state, user, next }) {
      return state.objects.filter(object => ['read', 'write'].some(right =>
        allowed(state, user, next.session, object.id, right))).map(summary);
    } },
    read: { title: 'Читати дані', fields: ['object'], run(context) {
      return check(context, 'read').text;
    } },
    write: { title: 'Редагувати дані', fields: ['object', 'text'], run(context) {
      check(context, 'write').text = content(context.args.text);
      return 'Дані оновлено.';
    } },
    grant: { title: 'Надати постійне право ролі', admin: true,
      fields: ['role', 'object', 'sessionRight'], run: context => policy(context, 'permissions', true) },
    revoke: { title: 'Відкликати постійне право ролі', admin: true,
      fields: ['role', 'object', 'sessionRight'], run: context => policy(context, 'permissions', false) },
    offer: { title: 'Погодити сеансове право для ролі', admin: true,
      fields: ['role', 'object', 'sessionRight'], run: context => policy(context, 'offers', true) },
    withdraw: { title: 'Скасувати погодження сеансового права', admin: true,
      fields: ['role', 'object', 'sessionRight'], run: context => policy(context, 'offers', false) },
    enableTemporary: { title: 'Активувати погоджене право в цьому сеансі',
      fields: ['role', 'object', 'sessionRight'], run(context) {
        const object = target(context);
        const { state, args, user, next } = context;
        const role = validRole(args.role);
        const right = validRight(args.sessionRight);
        const offer = state.offers.find(matching(right, object.id, role));
        permit(activeRoles(user, next.session).includes(role) && offer,
          'Потрібні активна роль і погодження адміністратора для цієї дії та файла.');
        if (!next.session.temporary.some(item => item.offerId === offer.id)) {
          next.session.temporary.push({ offerId: offer.id, role, right, objectId: object.id });
        }
        return 'Сеансове право активовано.';
      } },
    disableTemporary: { title: 'Прибрати право з поточного сеансу',
      fields: ['role', 'object', 'sessionRight'], run(context) {
        const object = target(context);
        const { args, next } = context;
        const matches = matching(validRight(args.sessionRight), object.id, validRole(args.role));
        next.session.temporary = next.session.temporary.filter(item => !matches(item));
        return 'Сеансове право прибрано.';
      } },
    demo: { title: 'Демонстрація моделі RBAC', run() {
      return {
        'SSD блокує призначення Аудитора Адміністратору': conflict(ssd, ['admin'], 'auditor'),
        'DSD блокує активацію Редактора з активним Менеджером':
          conflict(dsd, ['manager'], 'editor'),
      };
    } },
  },
};
