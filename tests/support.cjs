'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const manifest = require('../manifest.json');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function run(ctx, file) {
  vm.runInContext(read(file), ctx, { filename: file });
}

// 用清单里的实际顺序执行脚本。每次测试都创建独立的文档和命名空间。
function content(hash = '#/other') {
  const url = new URL(manifest.content_scripts[0].matches[0].replace('*', '') + hash);
  const events = {};
  const receive = (name, fn) => {
    events[name] = fn;
  };
  const ctx = vm.createContext({
    URL,
    URLSearchParams,
    console,
    crypto: webcrypto,
    location: url,
    clearTimeout,
    setTimeout,
    chrome: {
      runtime: { onMessage: { addListener: fn => receive('message', fn) }, sendMessage: async () => false },
    },
    document: { hidden: false, addEventListener: receive, querySelectorAll: () => [] },
    window: { addEventListener: receive },
    setInterval: fn => receive('tick', fn),
  });
  for (const entry of manifest.content_scripts) {
    if (entry.world !== 'MAIN') for (const file of entry.js) run(ctx, file);
  }
  return { app: ctx.LawCheck, events, url };
}

function worker() {
  const source = manifest.background.service_worker;
  const data = new Map();
  const storage = {
    async get(key) {
      if (key === null) return Object.fromEntries(data);
      return { [key]: structuredClone(data.get(key)) };
    },
    async set(entries) {
      for (const [key, val] of Object.entries(entries)) data.set(key, structuredClone(val));
    },
    async remove(keys) {
      for (const key of [].concat(keys)) data.delete(key);
    },
  };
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
  const chrome = { runtime: { id: 'test', onMessage: event('request') }, storage: { session: storage }, tabs };
  const ctx = vm.createContext({
    chrome,
    console,
    URL,
    URLSearchParams,
    importScripts(...files) {
      for (const file of files) run(ctx, path.join(path.dirname(source), file));
    },
  });
  run(ctx, source);
  const send = (msg, sender) => new Promise(resolve => listeners.request(msg, sender, resolve));
  return { app: ctx.LawCheck, tabs, listeners, send };
}

module.exports = { manifest, read, content, worker };
