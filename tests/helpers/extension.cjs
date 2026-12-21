'use strict';

const { afterEach } = require('node:test');
const { IDBFactory, IDBKeyRange } = require('fake-indexeddb');
const { createDatabase } = require('../../src/entrypoints/background/database.ts');
const { createStorage } = require('../../src/entrypoints/background/storage.ts');
const { platform, MATCH } = require('../../src/utils/platform.ts');
const { startContent, createPageServices } = require('../../src/entrypoints/assistant.content/controller.js');
const { startWorker } = require('../../src/entrypoints/background/worker.ts');
const { goals } = require('../../src/entrypoints/assistant.content/task/goals.js');
const { createRunner } = require('../../src/entrypoints/assistant.content/task/runner.js');
const { createNavigation } = require('../../src/entrypoints/assistant.content/task/navigation.js');
const appBase = new URL('.', MATCH).href;

// 每个测试文件由 node:test 隔离。用例结束后归还当前进程的浏览器全局对象。
const globals = new Map();
const databases = new Set();
function provide(name, value) {
  if (!globals.has(name)) globals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperty(globalThis, name, { configurable: true, value });
}

afterEach(() => {
  for (const db of databases) db.close();
  databases.clear();
  for (const [name, descriptor] of globals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  }
  globals.clear();
});

function content(hash = '#/other', createPanel = () => { throw new Error('非列表页不能创建面板'); }) {
  const url = new URL(hash, appBase);
  const events = {};
  provide('location', url);
  provide('document', { hidden: false, querySelectorAll: () => [] });
  provide('window', {});
  provide('chrome', {
    runtime: {
      id: 'test',
      getManifest: () => ({ name: 'UniLaw' }),
      onMessage: {
        addListener: fn => { events.message = fn; },
        removeListener: () => { delete events.message; },
      },
      sendMessage: async () => false,
    },
  });
  const ctx = {
    addEventListener: (_, name, fn) => { events[name] = fn; },
    onInvalidated: fn => {
      events.dispose = () => {
        ctx.isInvalid = true;
        fn();
      };
    },
    setInterval: fn => { events.tick = fn; },
    setTimeout,
  };
  const services = createPageServices();
  const app = {
    ...services,
    platform,
    goals,
    createRunner: hooks => createRunner(services, hooks),
    createNavigation: hooks => createNavigation(services, hooks),
  };
  startContent(ctx, createPanel, services);
  return { app, events, url };
}

function memoryStorage() {
  const data = new Map();
  return {
    async get(key) {
      if (key === null) return structuredClone(Object.fromEntries(data));
      return { [key]: structuredClone(data.get(key)) };
    },
    async set(entries) {
      for (const [key, val] of Object.entries(entries)) data.set(key, structuredClone(val));
    },
    async remove(keys) {
      for (const key of [].concat(keys)) data.delete(key);
    },
  };
}

function worker({ local = memoryStorage(), indexedDB = new IDBFactory() } = {}, session = memoryStorage()) {
  const listeners = {};
  const event = name => ({
    addListener: fn => {
      listeners[name] = fn;
    },
  });
  const tabs = {
    onActivated: event('active'),
    onDetached: event('detach'),
    onUpdated: event('updated'),
    onRemoved: event('removed'),
  };
  const chrome = { runtime: { id: 'test', onMessage: event('request') }, storage: { session, local }, tabs };
  const db = createDatabase(local, { indexedDB, IDBKeyRange });
  databases.add(db);
  startWorker(chrome, createStorage(chrome, db));
  const send = (msg, sender) => new Promise(resolve => listeners.request(msg, sender, resolve));
  return { app: { platform }, tabs, listeners, send, db, indexedDB, local, session };
}

module.exports = { appBase, content, worker };
