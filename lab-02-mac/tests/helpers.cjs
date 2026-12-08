'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createEngine } = require('../src/core');
const model = require('../src/model');

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'storage-lab-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const connect = () => createEngine(model, directory);
  const admin = connect();
  const demo = connect();
  const adminInfo = admin.execute('login', { login: 'admin', password: 'Admin-demo-42' });
  if (model.sessionFields?.().active) admin.execute('activate', { role: 'admin' });
  const demoInfo = demo.execute('login', { login: 'demo', password: 'User-demo-42' });
  const disk = () => JSON.parse(fs.readFileSync(path.join(directory, 'state.json'), 'utf8'));
  return { admin, demo, connect, disk, adminInfo, demoInfo, directory };
}

function account(engine, login) {
  const user = engine.execute('register', { login, password: 'Test-password-42' });
  engine.execute('login', { login, password: 'Test-password-42' });
  return user;
}

function denied(engine, command, args, pattern = /повноважень/) {
  assert.throws(() => engine.execute(command, args), pattern);
}

module.exports = { fixture, account, denied };
