'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fixture, account, denied } = require('./helpers.cjs');

test('Реєстрація, UUID, індивідуальні солі та автентифікація', t => {
  const { connect, disk } = fixture(t);
  const shell = connect();
  const first = account(shell, 'first');
  const second = account(shell, 'second');
  assert.match(first.id, /^[0-9a-f-]{36}$/);
  assert.notEqual(first.id, second.id);
  assert.equal(first.hash, undefined);
  const [storedFirst, storedSecond] = disk().users.slice(-2);
  assert.notEqual(storedFirst.salt, storedSecond.salt);
  assert.notEqual(storedFirst.hash, storedSecond.hash);
  assert.match(storedFirst.hash, /^[0-9a-f]{128}$/);
  assert.doesNotMatch(JSON.stringify(disk()), /Test-password-42/);
  denied(shell, 'login', { login: 'first', password: 'wrong-password' }, /Неправильний/);
  assert.equal(connect().execute('login', { login: 'FIRST', password: 'Test-password-42' }).user.id,
    first.id);
});

test('Некоректний ввід та повторний логін не змінюють стан', t => {
  const { connect, disk } = fixture(t);
  const shell = connect();
  denied(shell, 'register', { login: 'wrong login', password: 'Test-password-42' }, /Логін має/);
  denied(shell, 'register', { login: 'valid', password: 'short' }, /Пароль повинен/);
  account(shell, 'valid');
  denied(shell, 'register', { login: 'VALID', password: 'Test-password-42' }, /зайнятий/);
  denied(shell, 'constructor', {}, /Невідома команда/);
  assert.equal(disk().users.length, 3);
});

test('Адміністрування, блокування користувача та завершення старого сеансу', t => {
  const { admin, demo, connect, demoInfo } = fixture(t);
  assert.ok(admin.execute('users').some(user => user.id === demoInfo.user.id));
  assert.equal(demo.menu().some(([name]) => name === 'enabled'), false);
  denied(demo, 'enabled', { user: 'admin', enabled: 'ні' });
  admin.execute('enabled', { user: 'demo', enabled: 'ні' });
  denied(demo, 'whoami', {});
  denied(connect(), 'login', { login: 'demo', password: 'User-demo-42' }, /Неправильний/);
  admin.execute('enabled', { user: 'demo', enabled: 'так' });
  denied(demo, 'whoami', {});
  assert.equal(demo.execute('login', { login: 'demo', password: 'User-demo-42' }).user.id,
    demoInfo.user.id);
});

test('Аудит з полями події, фільтрами та трьома режимами запису', t => {
  const { admin, demo, disk, demoInfo } = fixture(t);
  denied(demo, 'audit', {});
  demo.execute('whoami');
  assert.ok(admin.execute('audit', { filter: 'success' }).every(event => event.result === 'success'));
  assert.ok(admin.execute('audit', { filter: 'failure' }).some(event => event.operation === 'audit'));
  const all = admin.execute('audit', { filter: 'all' });
  assert.ok(all.some(event => event.result === 'success'));
  assert.ok(all.some(event => event.result === 'failure'));
  const event = all.find(item => item.operation === 'whoami');
  assert.equal(event.subjectId, demoInfo.user.id);
  assert.equal(event.objectId, null);
  assert.ok(Number.isFinite(Date.parse(event.timestamp)));
  admin.execute('auditMode', { mode: 'failure' });
  const before = disk().audit.length;
  demo.execute('whoami');
  denied(demo, 'audit', {});
  denied(demo, 'unknown', {}, /Невідома/);
  assert.deepEqual(disk().audit.slice(before).map(item => item.result), ['failure']);
  admin.execute('auditMode', { mode: 'success' });
  const changed = disk().audit.length;
  denied(demo, 'audit', {});
  demo.execute('whoami');
  assert.deepEqual(disk().audit.slice(changed).map(item => item.result), ['success']);
});

test('Сховище відновлює дані, а паралельний запис відхиляється', t => {
  const { directory, admin, connect, disk } = fixture(t);
  const fs = require('node:fs');
  const path = require('node:path');
  const caller = connect();
  const registered = account(caller, 'persisted');
  const lock = path.join(directory, 'state.lock');
  fs.writeFileSync(lock, '');
  try {
    denied(admin, 'users', {}, /Сховище зайняте/);
  } finally {
    fs.unlinkSync(lock);
  }
  assert.equal(connect().execute('login', {
    login: 'persisted', password: 'Test-password-42',
  }).user.id, registered.id);
  assert.ok(disk().objects.length > 0);
});
