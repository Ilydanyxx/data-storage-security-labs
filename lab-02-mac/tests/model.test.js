'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fixture, denied } = require('./helpers.cjs');

test('MAC: No Read Up і No Write Down перевіряються окремо', t => {
  const { demo, admin, connect } = fixture(t);
  const publicFile = 'Відкрита довідка';
  const secretFile = 'Таємна довідка';
  assert.match(demo.execute('read', { object: publicFile }), /відкритий/);
  denied(demo, 'read', { object: secretFile }, /No Read Up/);
  denied(demo, 'create', { name: 'Некоректна мітка', level: '9', text: '' }, /від 0 до 3/);
  assert.deepEqual(demo.execute('list').map(item => item.name), [publicFile]);
  demo.execute('write', { object: secretFile, text: 'Дозволений запис вгору' });
  denied(admin, 'write', { object: publicFile, text: 'Заборонено' }, /No Write Down/);
  denied(admin, 'create', { name: 'Нижча мітка', level: '0', text: '' }, /No Write Down/);
  assert.equal(admin.execute('read', { object: secretFile }), 'Дозволений запис вгору');
  const one = admin.execute('create', { name: 'Файл один', level: '3', text: '' });
  const two = admin.execute('create', { name: 'Файл два', level: '3', text: '' });
  assert.notEqual(one.id, two.id);
  const reopened = connect();
  reopened.execute('login', { login: 'admin', password: 'Admin-demo-42' });
  assert.equal(reopened.execute('read', { object: one.id }), '');
});

test('MAC: підтвердження допуску, мітки об’єкта та перевірка цілі процесу', t => {
  const { admin, demo } = fixture(t);
  const secret = 'Таємна довідка';
  const open = 'Відкрита довідка';
  denied(demo, 'clearance', { user: 'demo', level: '2' });
  denied(demo, 'startProcess', { object: open, level: '1' }, /Рівень процесу/);
  denied(demo, 'startProcess', { object: secret, level: '0' }, /Мітка цільового/);
  admin.execute('clearance', { user: 'demo', level: '2' });
  denied(demo, 'read', { object: secret });
  demo.execute('login', { login: 'demo', password: 'User-demo-42' });
  const low = demo.execute('startProcess', { object: secret, level: '1' });
  denied(demo, 'read', { object: secret, process: low.id }, /No Read Up/);
  const process = demo.execute('startProcess', { object: secret, level: '2' });
  assert.match(demo.execute('read', { object: secret, process: process.id }), /таємний/);
  denied(demo, 'read', { object: open, process: process.id }, /цілі/);
  const publicProcess = demo.execute('startProcess', { object: open, level: '0' });
  denied(demo, 'write', { object: open, process: publicProcess.id, text: 'Текст' },
    /Правило оболонки/);
  demo.execute('stopProcess', { process: low.id });
  assert.equal(demo.execute('processes').length, 2);
  denied(demo, 'read', { object: secret, process: low.id }, /не знайдено/);
  admin.execute('classify', { object: secret, level: '3' });
  denied(demo, 'read', { object: secret, process: process.id }, /чинному допуску/);
  denied(admin, 'classify', { object: secret, level: '0' }, /Зниження/);
});

test('MAC: навчальна демонстрація відхиляє потік від таємного рівня до відкритого', t => {
  const { demo, disk } = fixture(t);
  const before = disk().objects;
  assert.deepEqual(Object.values(demo.execute('demo')), [true, false, false]);
  assert.deepEqual(disk().objects, before);
});
