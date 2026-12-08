'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fixture, account, denied } = require('./helpers.cjs');

test('DAC: UUID об’єктів, перегляд, CRUD та перевірка ACL для кожної дії', t => {
  const { demo, admin, connect, disk } = fixture(t);
  const one = demo.execute('create', { name: 'Перший', text: 'Початок' });
  const two = demo.execute('create', { name: 'Другий', text: 'Другий' });
  assert.notEqual(one.id, two.id);
  assert.equal(one.text, undefined);
  denied(demo, 'create', { name: 'Перший', text: '' }, /зайнято/);
  denied(demo, 'create', { name: ' ', text: '' }, /непорожній/);
  demo.execute('write', { object: one.id, text: 'Новий текст' });
  assert.equal(admin.execute('read', { object: one.id }), 'Новий текст');
  const another = connect();
  account(another, 'other');
  assert.deepEqual(another.execute('list'), []);
  for (const command of ['read', 'write', 'delete']) {
    denied(another, command, { object: one.id, text: 'спроба' }, /ACL/);
  }
  assert.ok(disk().audit.some(event => event.objectId === one.id && event.result === 'failure'));
  const reopened = connect();
  reopened.execute('login', { login: 'demo', password: 'User-demo-42' });
  assert.equal(reopened.execute('read', { object: one.id }), 'Новий текст');
  reopened.execute('delete', { object: one.id });
  denied(demo, 'read', { object: one.id }, /не знайдено/);
});

test('DAC: призначення, передавання та каскадне відкликання', t => {
  const { demo, admin, connect } = fixture(t);
  const first = connect();
  const second = connect();
  account(first, 'first');
  account(second, 'second');
  const { id: object } = demo.execute('create', { name: 'Запис', text: 'Дані' });
  const read = { object, user: 'first', right: 'read' };
  const delegation = { ...read, right: 'delegate' };
  demo.execute('grant', read);
  assert.equal(first.execute('read', { object }), 'Дані');
  denied(first, 'delegate', { ...read, user: 'second' }, /потрібні/);
  demo.execute('grant', delegation);
  denied(first, 'grant', { ...read, user: 'second' }, /власнику/);
  denied(first, 'delegate', { ...read, user: 'second', right: 'write' }, /потрібні/);
  first.execute('delegate', { ...read, user: 'second' });
  assert.equal(second.execute('read', { object }), 'Дані');
  admin.execute('grant', { ...read, user: 'second' });
  admin.execute('revoke', delegation);
  assert.equal(demo.execute('acl', { object }).grants.length, 2);
  assert.equal(second.execute('read', { object }), 'Дані');
  admin.execute('revoke', { ...read, user: 'second' });
  denied(second, 'read', { object }, /ACL/);
});

test('DAC: однаковий суб’єкт дає однакове рішення в навчальній симуляції', t => {
  const { demo, disk } = fixture(t);
  const before = disk().objects;
  assert.deepEqual(Object.values(demo.execute('demo')), [true, true, true]);
  assert.deepEqual(disk().objects, before);
});
