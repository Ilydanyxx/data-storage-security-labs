'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  randomUUID, randomBytes, scryptSync, timingSafeEqual,
} = require('node:crypto');

const auditModes = ['all', 'success', 'failure'];

class InputError extends Error {}
class AccessDenied extends InputError {}

function requireInput(condition, message) {
  if (!condition) throw new InputError(message);
}

function permit(condition, message = 'Недостатньо повноважень.') {
  if (!condition) throw new AccessDenied(message);
}

function label(value, maximum = 100) {
  requireInput(typeof value === 'string' && value.trim().length > 0
    && value.length <= maximum && !/[\x00-\x1f\x7f-\x9f]/u.test(value),
  'Введіть непорожній текст допустимої довжини без керівних символів.');
  return value.trim();
}

function content(value) {
  requireInput(typeof value === 'string' && value.length <= 10000
    && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u.test(value),
  'Вміст повинен містити до 10 000 символів без керівних символів.');
  return value;
}

function credentials(password) {
  requireInput(typeof password === 'string'
    && password.length >= 8 && password.length <= 128,
  'Пароль повинен містити від 8 до 128 символів.');
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}

function addUser(state, model, name, password, admin = false) {
  const login = label(name, 32).toLowerCase();
  requireInput(/^[a-z0-9][a-z0-9_.-]*$/.test(login),
    'Логін має складатися з латинських літер, цифр, крапки, дефіса або підкреслення.');
  requireInput(!state.users.some(user => user.login === login), 'Логін уже зайнятий.');
  const user = {
    id: randomUUID(), login, enabled: true, ...credentials(password),
    ...model.userFields(admin),
  };
  state.users.push(user);
  return user;
}

function findUser(state, id) {
  const user = state.users.find(item => item.id === id || item.login === id);
  requireInput(user, 'Користувача не знайдено.');
  return user;
}

function publicUser({ salt, hash, ...user }) {
  return user;
}

function findObject(state, id) {
  const object = state.objects.find(item => item.id === id || item.name === id);
  requireInput(object, 'Об’єкт не знайдено.');
  return object;
}

function addObject(state, name, text, fields) {
  const normalized = label(name);
  requireInput(!state.objects.some(item => item.name === normalized || item.id === normalized)
    && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(normalized),
  'Назву вже зайнято або зарезервовано для ідентифікатора.');
  const object = { id: randomUUID(), name: normalized, text: content(text), ...fields };
  state.objects.push(object);
  return object;
}

function metadata({ text, ...object }) {
  return object;
}

const common = {
  register: { title: 'Реєстрація', public: true, fields: ['login', 'password'],
    run({ state, model, args, event }) {
      const user = addUser(state, model, args.login, args.password);
      event.subjectId = user.id;
      return publicUser(user);
    } },
  login: { title: 'Вхід до системи', public: true, fields: ['login', 'password'],
    run({ state, model, args, event, next }) {
      requireInput(typeof args.login === 'string', 'Введіть логін.');
      const user = state.users.find(item => item.login === args.login.trim().toLowerCase());
      event.subjectId = user?.id ?? null;
      const password = args.password;
      permit(typeof password === 'string' && password.length <= 128,
        'Неправильний логін або пароль.');
      const computed = scryptSync(password, user?.salt ?? '0'.repeat(32), 64);
      const expected = Buffer.from(user?.hash ?? '0'.repeat(128), 'hex');
      permit(timingSafeEqual(computed, expected) && user?.enabled,
        'Неправильний логін або пароль.');
      next.session = {
        id: randomUUID(), userId: user.id, revision: user.sessionRevision ?? 0,
        ...model.sessionFields?.(),
      };
      return { user: publicUser(user), sessionId: next.session.id };
    } },
  logout: { title: 'Завершення сеансу', run({ next }) {
    next.session = null;
    return 'Сеанс завершено.';
  } },
  whoami: { title: 'Поточний сеанс', run({ user, next }) {
    return { user: publicUser(user), session: next.session };
  } },
  users: { title: 'Список користувачів', admin: true, run({ state }) {
    return state.users.map(publicUser);
  } },
  enabled: { title: 'Змінити стан користувача', admin: true, fields: ['user', 'enabled'],
    run({ state, model, user, args, event }) {
      const target = findUser(state, args.user);
      event.objectId = target.id;
      permit(target.id !== user.id, 'Поточний обліковий запис має залишатися активним.');
      requireInput(['так', 'ні'].includes(args.enabled), 'Введіть так або ні.');
      const enabled = args.enabled === 'так';
      if (target.enabled !== enabled) {
        target.sessionRevision = (target.sessionRevision ?? 0) + 1;
        target.enabled = enabled;
      }
      model.userStateChanged?.(state, target);
      return publicUser(target);
    } },
  auditMode: { title: 'Налаштувати журнал аудиту', admin: true, fields: ['mode'],
    run({ state, args }) {
      requireInput(auditModes.includes(args.mode), 'Режим має бути all, success або failure.');
      state.auditMode = args.mode;
      return state.auditMode;
    } },
  audit: { title: 'Переглянути журнал аудиту', review: true, fields: ['filter'],
    run({ state, args }) {
      const filter = args.filter || 'all';
      requireInput(auditModes.includes(filter), 'Фільтр має бути all, success або failure.');
      return state.audit.filter(event => matchesAudit(event, filter));
    } },
};

function matchesAudit(event, mode) {
  return mode === 'all' || mode === event.result;
}

function save(file, state) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(state, null, 2) + '\n',
      { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function createEngine(model, directory) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, 'state.json');
  const lock = path.join(directory, 'state.lock');
  const commands = { ...common, ...model.commands };
  let session = null;

  // Файл блокування серіалізує читання та запис між екземплярами оболонки.
  function locked(action) {
    let descriptor;
    try {
      descriptor = fs.openSync(lock, 'wx', 0o600);
    } catch (error) {
      if (error.code === 'EEXIST') throw new InputError('Сховище зайняте. Повторіть дію.');
      throw error;
    }
    try {
      return action();
    } finally {
      fs.closeSync(descriptor);
      fs.unlinkSync(lock);
    }
  }

  function load() {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const state = { users: [], objects: [], audit: [], auditMode: 'all', ...structuredClone(model.initial) };
      const admin = addUser(state, model, 'admin', 'Admin-demo-42', true);
      const demo = addUser(state, model, 'demo', 'User-demo-42');
      model.seed(state, admin, demo);
      save(file, state);
      return state;
    }
  }

  function privileges(state) {
    const user = session && state.users.find(item => item.id === session.userId && item.enabled
      && (item.sessionRevision ?? 0) === session.revision);
    const admin = Boolean(user && model.isAdmin(user, session));
    return { user, admin, review: admin || Boolean(user && model.canReview?.(user, session)) };
  }

  function available(command, access) {
    if (command.public) return true;
    if (command.admin) return access.admin;
    if (command.review) return access.review;
    return Boolean(access.user);
  }

  return {
    menu() {
      const access = locked(() => privileges(load()));
      return Object.entries(commands).filter(([, command]) => available(command, access));
    },

    execute(operation, args = {}) {
      return locked(() => {
        const original = load();
        const state = structuredClone(original);
        const access = privileges(state);
        const next = { session: structuredClone(session) };
        const event = {
          timestamp: new Date().toISOString(),
          subjectId: access.user?.id ?? null,
          objectId: null,
          operation,
          result: 'success',
        };
        let output;
        let failure;
        const command = Object.hasOwn(commands, operation) && commands[operation];
        try {
          requireInput(command, 'Невідома команда.');
          permit(available(command, access));
          output = command.run({ state, model, ...access, next, args, event });
        } catch (error) {
          if (!(error instanceof InputError)) throw error;
          failure = error;
          event.result = error instanceof AccessDenied ? 'failure' : 'error';
        }

        // Зміни відхиленої команди відкидаються. Аудит і дані фіксуються одним записом.
        const committed = failure ? original : state;
        if (matchesAudit(event, original.auditMode)) committed.audit.push(event);
        if (!failure || matchesAudit(event, original.auditMode)) save(file, committed);
        if (failure) throw failure;
        session = next.session;
        return structuredClone(output);
      });
    },
  };
}

module.exports = {
  AccessDenied, InputError, requireInput, permit, label, content,
  findUser, addObject, findObject, metadata, createEngine, publicUser,
};
