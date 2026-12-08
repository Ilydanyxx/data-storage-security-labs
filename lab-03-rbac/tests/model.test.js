'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fixture, account, denied } = require('./helpers.cjs');

test('RBAC: SSD, DSD та активація лише призначених ролей', t => {
  const { demo, admin, connect } = fixture(t);
  const auditor = connect();
  account(auditor, 'reviewer');
  admin.execute('assign', { user: 'reviewer', role: 'auditor' });
  denied(admin, 'assign', { user: 'reviewer', role: 'admin' }, /SSD/);
  denied(admin, 'assign', { user: 'admin', role: 'auditor' }, /SSD/);
  denied(demo, 'activate', { role: 'admin' }, /не призначено/);
  demo.execute('activate', { role: 'manager' });
  denied(demo, 'activate', { role: 'editor' }, /DSD/);
  demo.execute('deactivate', { role: 'manager' });
  assert.deepEqual(demo.execute('activate', { role: 'editor' }), ['editor']);
  auditor.execute('activate', { role: 'auditor' });
  assert.ok(auditor.execute('audit', { filter: 'failure' }).length > 0);
  denied(auditor, 'auditMode', { mode: 'success' });
  admin.execute('unassign', { user: 'reviewer', role: 'auditor' });
  denied(auditor, 'audit', {});
});

test('RBAC: постійні дозволи, створення і видалення файлів, повторне завантаження', t => {
  const { demo, admin, connect } = fixture(t);
  denied(demo, 'create', { name: 'Дані', text: 'Запис' }, /активуйте/);
  const first = admin.execute('create', { name: 'Перший', text: 'Дані' });
  const second = admin.execute('create', { name: 'Другий', text: '' });
  assert.notEqual(first.id, second.id);
  const permission = { role: 'user', object: first.id, sessionRight: 'read' };
  denied(demo, 'grant', permission);
  admin.execute('grant', permission);
  denied(demo, 'read', permission, /не надають/);
  demo.execute('activate', { role: 'user' });
  assert.equal(demo.execute('read', permission), 'Дані');
  const reopened = connect();
  reopened.execute('login', { login: 'demo', password: 'User-demo-42' });
  reopened.execute('activate', { role: 'user' });
  assert.equal(reopened.execute('read', permission), 'Дані');
  admin.execute('revoke', permission);
  denied(demo, 'read', permission, /не надають/);
  admin.execute('delete', permission);
  denied(demo, 'read', permission, /не знайдено/);
});

test('RBAC: сеансовий дозвіл обмежено роллю, файлом і чинним погодженням', t => {
  const { demo, admin } = fixture(t);
  const args = { role: 'editor', object: 'Навчальний файл', sessionRight: 'write', text: 'Новий' };
  denied(demo, 'enableTemporary', args, /активна роль/);
  demo.execute('activate', { role: 'manager' });
  denied(demo, 'enableTemporary', args, /активна роль/);
  demo.execute('deactivate', { role: 'manager' });
  demo.execute('activate', { role: 'editor' });
  denied(demo, 'enableTemporary', { ...args, sessionRight: 'delete' }, /read або write/);
  denied(demo, 'enableTemporary', { ...args, sessionRight: 'read' }, /погодження/);
  denied(demo, 'write', args, /не надають/);
  demo.execute('enableTemporary', args);
  demo.execute('write', args);
  demo.execute('disableTemporary', args);
  denied(demo, 'write', args, /не надають/);
  demo.execute('enableTemporary', args);
  admin.execute('withdraw', args);
  admin.execute('offer', args);
  denied(demo, 'write', args, /не надають/);
  demo.execute('enableTemporary', args);
  demo.execute('deactivate', { role: 'editor' });
  demo.execute('activate', { role: 'editor' });
  denied(demo, 'write', args, /не надають/);
});

test('RBAC: два сеанси мають різні UUID та окремі ролі й дозволи', t => {
  const { demo, connect, demoInfo } = fixture(t);
  const separate = connect();
  const info = separate.execute('login', { login: 'demo', password: 'User-demo-42' });
  assert.notEqual(info.sessionId, demoInfo.sessionId);
  demo.execute('activate', { role: 'editor' });
  separate.execute('activate', { role: 'manager' });
  const args = { role: 'editor', object: 'Навчальний файл', sessionRight: 'write', text: 'Новий' };
  demo.execute('enableTemporary', args);
  denied(separate, 'write', args, /не надають/);
  demo.execute('logout');
  denied(demo, 'write', args);
  assert.deepEqual(separate.execute('whoami').session.active, ['manager']);
  assert.deepEqual(Object.values(separate.execute('demo')), [true, true]);
});
