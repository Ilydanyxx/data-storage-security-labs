'use strict';

const {
  requireInput, permit, findUser, addObject, findObject, content, metadata,
} = require('./core');

const rights = ['read', 'write', 'delete', 'delegate'];

function grantKey(grant) {
  return `${grant.from}/${grant.to}/${grant.right}`;
}

// Будуємо ефективний ACL від довірених джерел до кінцевих отримувачів.
function resolveAcl(state, object) {
  const active = new Map(state.users.filter(user => user.enabled).map(user => [user.id, user]));
  const effective = new Map([...active.keys()].map(id => [id, new Set()]));
  const valid = new Set();
  for (const [id, user] of active) {
    if (id === object.ownerId || user.admin) effective.set(id, new Set(rights));
  }
  let changed;
  do {
    changed = false;
    for (const grant of object.grants) {
      const source = effective.get(grant.from);
      if (!active.has(grant.to) || !source?.has('delegate') || !source.has(grant.right)) continue;
      valid.add(grantKey(grant));
      const target = effective.get(grant.to);
      if (!target.has(grant.right)) {
        target.add(grant.right);
        changed = true;
      }
    }
  } while (changed);
  return { effective, valid };
}

function prune(state, object) {
  const { valid } = resolveAcl(state, object);
  object.grants = object.grants.filter(grant => valid.has(grantKey(grant)));
}

function allowed(state, user, object, right) {
  return Boolean(resolveAcl(state, object).effective.get(user.id)?.has(right));
}

function target({ state, args, event }) {
  const object = findObject(state, args.object);
  event.objectId = object.id;
  return object;
}

function access(context, right) {
  const object = target(context);
  permit(allowed(context.state, context.user, object, right), 'ACL не надає потрібного права.');
  return object;
}

function changeGrant(context, action) {
  const { state, user, args, admin } = context;
  const object = target(context);
  const recipient = findUser(state, args.user);
  requireInput(rights.includes(args.right), 'Невідоме право.');
  requireInput(recipient.id !== user.id && recipient.id !== object.ownerId,
    'Оберіть іншого користувача, який не є власником.');
  const grant = { from: user.id, to: recipient.id, right: args.right };
  const existing = object.grants.find(item => grantKey(item) === grantKey(grant));

  if (action === 'grant') {
    permit(user.id === object.ownerId || admin, 'Пряме призначення доступне власнику або адміністратору.');
  }
  if (action !== 'revoke') {
    permit(recipient.enabled, 'Отримувач має бути активним.');
    permit(allowed(state, user, object, 'delegate') && allowed(state, user, object, args.right),
      'Для передавання потрібні право делегування та саме передаване право.');
    if (!existing) object.grants.push(grant);
    return 'Право надано.';
  }

  const root = admin || user.id === object.ownerId;
  permit(root || existing, 'Можна відкликати власне надання або керувати ACL як власник чи адміністратор.');
  object.grants = object.grants.filter(item => !(item.to === recipient.id
    && item.right === args.right && (root || item.from === user.id)));
  prune(state, object);
  return 'Право відкликано. Залежні надання перевірено.';
}

module.exports = {
  title: 'Лабораторна робота 1 · Дискреційне ядро безпеки',
  userFields: admin => ({ admin }),
  isAdmin: user => user.admin,
  userStateChanged(state, user) {
    if (!user.enabled) state.objects.forEach(object => prune(state, object));
  },
  seed(state, admin, demo) {
    const object = addObject(state, 'Навчальний запис', 'Вигаданий запис DAC',
      { ownerId: admin.id, grants: [] });
    object.grants.push({ from: admin.id, to: demo.id, right: 'read' });
  },
  commands: {
    create: { title: 'Створити об’єкт', fields: ['name', 'text'], run({ state, user, args, event }) {
      const object = addObject(state, args.name, args.text, { ownerId: user.id, grants: [] });
      event.objectId = object.id;
      return metadata(object);
    } },
    list: { title: 'Доступні об’єкти', run({ state, user }) {
      return state.objects.map(object => {
        const { effective } = resolveAcl(state, object);
        return { id: object.id, name: object.name, rights: [...(effective.get(user.id) ?? [])] };
      }).filter(object => object.rights.length > 0);
    } },
    read: { title: 'Читати дані', fields: ['object'], run(context) {
      return access(context, 'read').text;
    } },
    write: { title: 'Редагувати дані', fields: ['object', 'text'], run(context) {
      access(context, 'write').text = content(context.args.text);
      return 'Дані оновлено.';
    } },
    delete: { title: 'Видалити об’єкт', fields: ['object'], run(context) {
      const object = access(context, 'delete');
      context.state.objects = context.state.objects.filter(item => item.id !== object.id);
      return 'Об’єкт видалено.';
    } },
    acl: { title: 'Переглянути ACL', fields: ['object'], run(context) {
      const object = target(context);
      permit(context.admin || context.user.id === object.ownerId);
      return metadata(object);
    } },
    grant: { title: 'Призначити право', fields: ['object', 'user', 'right'],
      run: context => changeGrant(context, 'grant') },
    delegate: { title: 'Передати право', fields: ['object', 'user', 'right'],
      run: context => changeGrant(context, 'delegate') },
    revoke: { title: 'Відкликати право', fields: ['object', 'user', 'right'],
      run: context => changeGrant(context, 'revoke') },
    demo: { title: 'Демонстрація моделі DAC', run() {
      // Синтетичні запити до монітора. Самі операції не виконуються.
      const user = { id: 'subject-demo', enabled: true };
      const owner = { id: 'owner-demo', enabled: true };
      const state = { users: [user, owner] };
      const source = { ownerId: owner.id, grants: [
        { from: owner.id, to: user.id, right: 'read' },
      ] };
      const destination = { ownerId: user.id, grants: [] };
      return {
        'Запит користувача на читання': allowed(state, user, source, 'read'),
        'Запит процесу з тим самим UUID на читання': allowed(state, user, source, 'read'),
        'Запит процесу на запис у власний об’єкт': allowed(state, user, destination, 'write'),
      };
    } },
  },
};
