import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { onTestFinished, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createDatabase } from '@/background/database';
import { createStorage } from '@/background/storage';
import { startWorker } from '@/background/worker';
import { type Context, createPageServices, startContent } from '@/content/controller';
import { createNavigation } from '@/content/navigation';
import { createRunner } from '@/content/runner';
import type { Hooks, Render } from '@/content/types';
import type { PanelActions } from '@/panel/app';
import { MATCH, platform } from '@/platform';
import type { RequestBackground, ToBackground } from '@/protocol';
import { goals } from '@/task/goals';
import type { ProgressSnapshot } from '@/types/storage';

export const checkpoint: ProgressSnapshot = {
  day: '2026-01-01',
  elapsedMs: 0,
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

export const stubRequest = (fn: (kind: keyof ToBackground, data?: object) => Promise<unknown>) =>
  fn as RequestBackground;

export const appBase = new URL('.', MATCH).href;

type Listener = (...args: unknown[]) => void;
type PanelFactory = (actions: PanelActions) => {
  draw: () => void;
  destroy: () => void;
  guide?: (enter: () => Promise<boolean>) => void;
};

export function content(
  hash = '#/work/personal-center',
  createPanel: PanelFactory = () => {
    throw new Error('该页面不应创建面板');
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
      getManifest: () => ({ name: 'uni-law' }),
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
  const controller = new AbortController();
  const ctx = {
    signal: controller.signal,
    isInvalid: false,
    addEventListener: (_target: EventTarget, name: string, fn: Listener) => {
      events[name] = fn;
    },
    onInvalidated: (fn: () => void) => {
      events.dispose = () => {
        ctx.isInvalid = true;
        controller.abort();
        fn();
      };
    },
    setInterval: (fn: Listener) => {
      events.tick = fn;
    },
    setTimeout,
  };
  const services = createPageServices(ctx.signal);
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
    (_, actions) => ({
      reset: vi.fn(),
      restore: vi.fn(),
      guide: vi.fn(),
      ...createPanel(actions),
    }),
    services
  );
  return { app, events, url };
}

function memoryStorage() {
  const data = new Map<string, unknown>();
  return {
    async getKeys() {
      return [...data.keys()];
    },
    async get(key: string | string[] | null) {
      if (key === null) return structuredClone(Object.fromEntries(data));
      if (Array.isArray(key))
        return structuredClone(Object.fromEntries(key.filter(k => data.has(k)).map(k => [k, data.get(k)])));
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

export function worker({ indexedDB = new IDBFactory() } = {}, session = memoryStorage()) {
  const listeners: Record<string, Listener> = {};
  const event = (name: string) => ({
    addListener(fn: Listener) {
      listeners[name] = fn;
    },
  });
  const tabs = {
    onReplaced: event('replaced'),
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
  const alarms = {
    onAlarm: event('alarm'),
    get: vi.fn().mockResolvedValue(undefined),
    create: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn().mockResolvedValue(true),
  };
  const api = {
    alarms,
    runtime: { id: 'test', onMessage: event('request') },
    storage: { session },
    tabs,
  } as unknown as typeof chrome;
  const db = createDatabase({ indexedDB, IDBKeyRange });
  onTestFinished(() => db.close());
  startWorker(api, createStorage(api.storage.session, db));
  const send = (msg: object, sender: object) =>
    // biome-ignore lint/suspicious/noExplicitAny: 模拟 Chrome 消息边界，测试也需要发送无效负载并断言拒绝结果。
    new Promise<any>(resolve => listeners.request!(msg, sender, resolve));
  return { app: { platform }, tabs, alarms, listeners, send, db, indexedDB, session };
}
