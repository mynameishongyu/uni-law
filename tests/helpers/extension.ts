import type { Context } from '@/content/controller';
import type { Hooks, Render } from '@/content/types';
import type { RequestBackground, ToBackground } from '@/protocol';
import type { ProgressSnapshot } from '@/types/storage';

export const checkpoint: ProgressSnapshot = {
  day: '2026-01-01',
  page: '1',
  cursor: 0,
  size: 1,
  paged: false,
  visited: [],
  mode: 'running',
  includeRead: true,
  multi: false,
  selected: '',
  column: '',
  signature: 'mock',
  reason: '',
  restoring: false,
  goal: null,
};

// 测试桩只实现当前用例需要的消息，业务代码仍受完整协议约束。
export const stubRequest = (fn: (kind: keyof ToBackground, data?: object) => Promise<unknown>) =>
  fn as RequestBackground;

import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { onTestFinished, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createDatabase } from '@/background/database';
import { createStorage } from '@/background/storage';
import { startWorker } from '@/background/worker';
import { createPageServices, startContent } from '@/content/controller';
import { createNavigation } from '@/content/navigation';
import { createRunner } from '@/content/runner';
import { MATCH, platform } from '@/platform';
import { goals } from '@/task/goals';

export const appBase = new URL('.', MATCH).href;

type Listener = (...args: unknown[]) => void;
type PanelFactory = () => { draw: () => void; destroy: () => void };

export function content(
  hash = '#/other',
  createPanel: PanelFactory = () => {
    throw new Error('非列表页不能创建面板');
  }
) {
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
        addListener: (fn: Listener) => {
          events.message = fn;
        },
        removeListener: () => {
          delete events.message;
        },
      },
      sendMessage: async () => false,
    },
  });
  const ctx = {
    isInvalid: false,
    addEventListener: (_target: EventTarget, name: string, fn: Listener) => {
      events[name] = fn;
    },
    onInvalidated: (fn: () => void) => {
      events.dispose = () => {
        ctx.isInvalid = true;
        fn();
      };
    },
    setInterval: (fn: Listener) => {
      events.tick = fn;
    },
    setTimeout,
  };
  const services = createPageServices();
  const app = {
    ...services,
    platform,
    goals,
    createRunner: (hooks: Render) => createRunner(services, hooks),
    createNavigation: (hooks: Partial<Hooks>) =>
      createNavigation(services, {
        stop: vi.fn(),
        pause: vi.fn(),
        finish: vi.fn(),
        ...hooks,
      }),
  };
  startContent(
    ctx as unknown as Context,
    () => ({
      reset: vi.fn(),
      restore: vi.fn(),
      ...createPanel(),
    }),
    services
  );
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

export function worker(
  { local = memoryStorage(), indexedDB = new IDBFactory() } = {},
  session = memoryStorage()
) {
  const listeners: Record<string, Listener> = {};
  const event = (name: string) => ({
    addListener(fn: Listener) {
      listeners[name] = fn;
    },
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
    runtime: { id: 'test', onMessage: event('request') },
    storage: { session, local },
    tabs,
  } as unknown as typeof chrome;
  const db = createDatabase(api.storage.local, { indexedDB, IDBKeyRange });
  onTestFinished(() => db.close());
  startWorker(api, createStorage(api, db));
  const send = (msg: object, sender: object) =>
    // biome-ignore lint/suspicious/noExplicitAny: 模拟 Chrome 消息边界，测试也需要发送无效负载并断言拒绝结果。
    new Promise<any>(resolve => listeners.request!(msg, sender, resolve));
  return { app: { platform }, tabs, listeners, send, db, indexedDB, local, session };
}
