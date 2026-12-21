import { onTestFinished, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { MATCH, platform } from '@/utils/platform';
import { startContent, createPageServices } from '@/entrypoints/assistant.content/controller';
import { goals } from '@/entrypoints/assistant.content/task/goals';
import { createRunner } from '@/entrypoints/assistant.content/task/runner';
import { createNavigation } from '@/entrypoints/assistant.content/task/navigation';
import { createDatabase } from '@/entrypoints/background/database';
import { createStorage } from '@/entrypoints/background/storage';
import { startWorker } from '@/entrypoints/background/worker';

export const appBase = new URL('.', MATCH).href;

type Listener = (...args: unknown[]) => void;
type PanelFactory = () => { draw: () => void; destroy: () => void };

export function content(hash = '#/other', createPanel: PanelFactory = () => {
  throw new Error('非列表页不能创建面板');
}) {
  const url = new URL(hash, appBase);
  const events: Record<string, Listener> = {};
  vi.stubGlobal('location', url);
  vi.stubGlobal('document', { hidden: false, querySelectorAll: () => [] });
  vi.stubGlobal('window', {});
  vi.stubGlobal('chrome', {
    runtime: {
      id: fakeBrowser.runtime.id,
      getManifest: () => ({ name: 'UniLaw' }),
      onMessage: {
        addListener: fn => { events.message = fn; },
        removeListener: () => { delete events.message; },
      },
      sendMessage: async () => false,
    },
  });
  const ctx = {
    isInvalid: false,
    addEventListener: (_target, name, fn) => { events[name] = fn; },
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

// 同一用例可以创建多个独立浏览器配置，分别控制重启时保留哪个存储区。
function memoryStorage() {
  const data = new Map<string, unknown>();
  return {
    async get(key: string | null) {
      if (key === null) return structuredClone(Object.fromEntries(data));
      return { [key]: structuredClone(data.get(key)) };
    },
    async set(entries: Record<string, unknown>) {
      for (const [key, val] of Object.entries(entries)) data.set(key, structuredClone(val));
    },
    async remove(keys: string | string[]) {
      for (const key of [keys].flat()) data.delete(key);
    },
  };
}

export function worker({ local = memoryStorage(), indexedDB = new IDBFactory() } = {}, session = memoryStorage()) {
  const listeners: Record<string, Listener> = {};
  const event = (name: string) => ({
    addListener(fn: Listener) { listeners[name] = fn; },
  });
  const tabs = {
    onActivated: event('active'),
    onDetached: event('detach'),
    onUpdated: event('updated'),
    onRemoved: event('removed'),
    sendMessage: vi.fn().mockName('tabs.sendMessage'),
    create: vi.fn().mockName('tabs.create'),
    get: vi.fn().mockName('tabs.get'),
    remove: vi.fn().mockName('tabs.remove'),
    reload: vi.fn().mockName('tabs.reload'),
  };
  const api = {
    runtime: { id: 'test', onMessage: event('request') }, storage: { session, local }, tabs,
  } as unknown as typeof chrome;
  const db = createDatabase(api.storage.local, { indexedDB, IDBKeyRange });
  onTestFinished(() => db.close());
  startWorker(api, createStorage(api, db));
  const send = (msg: object, sender: object) => new Promise<any>(resolve => listeners.request(msg, sender, resolve));
  return { app: { platform }, tabs, listeners, send, db, indexedDB, local, session };
}
