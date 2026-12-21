'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const manifest = require('../../manifest.json');
// 相对于清单的匹配路径解析站点目录，不对通配符做字符串替换。
const appBase = new URL('.', manifest.content_scripts[0].matches[0]).href;

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function run(ctx, file) {
  vm.runInContext(read(file), ctx, { filename: file });
}

// 纯业务模块在没有 DOM、网络和 chrome API 的环境中运行。
function model(...files) {
  const ctx = vm.createContext({ UniLaw: {} });
  for (const file of files) run(ctx, file);
  return ctx.UniLaw;
}

// 用清单里的实际顺序执行脚本。每次测试都创建独立的文档和命名空间。
function content(hash = '#/other') {
  const url = new URL(hash, appBase);
  const events = {};
  const receive = (name, fn) => {
    events[name] = fn;
  };
  const ctx = vm.createContext({
    URL,
    URLSearchParams,
    console,
    crypto: webcrypto,
    TextEncoder,
    location: url,
    clearTimeout,
    setTimeout,
    chrome: {
      runtime: {
        getManifest: () => manifest,
        onMessage: { addListener: fn => receive('message', fn) },
        sendMessage: async () => false,
      },
    },
    document: { hidden: false, addEventListener: receive, querySelectorAll: () => [] },
    window: { addEventListener: receive },
    setInterval: fn => receive('tick', fn),
  });
  for (const entry of manifest.content_scripts) {
    if (entry.world !== 'MAIN') for (const file of entry.js) run(ctx, file);
  }
  return { app: ctx.UniLaw, events, url };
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

function worker(local = memoryStorage(), session = memoryStorage()) {
  const source = manifest.background.service_worker;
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
  const ctx = vm.createContext({
    chrome,
    crypto: webcrypto,
    TextEncoder,
    console,
    URL,
    URLSearchParams,
    importScripts(...files) {
      for (const file of files) run(ctx, path.join(path.dirname(source), file));
    },
  });
  run(ctx, source);
  const send = (msg, sender) => new Promise(resolve => listeners.request(msg, sender, resolve));
  return { app: ctx.UniLaw, tabs, listeners, send, local, session };
}

module.exports = { manifest, appBase, read, model, content, worker };
