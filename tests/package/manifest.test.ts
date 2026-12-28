import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { expect, test } from 'vitest';
import { version } from '../../package.json';

test('生产 ZIP 只包含预期入口，保持 MV3、站点范围、权限和图标', async () => {
  const file = join(import.meta.dirname, '../../dist', `uni-law-${version}.zip`);
  const zip = await JSZip.loadAsync(readFileSync(file), { checkCRC32: true });
  const manifest: chrome.runtime.ManifestV3 = JSON.parse(
    await zip.file('uni-law/manifest.json')!.async('string')
  );
  expect(manifest.manifest_version).toBe(3);
  expect(manifest.version).toBe(version);
  expect(manifest.name).toBe('uni-law | 法治学习助手');
  expect(manifest.short_name).toBe('uni-law');
  expect(manifest.background?.service_worker).toBe('background.js');
  expect(manifest.permissions).toStrictEqual(['storage', 'alarms']);
  expect(Object.keys(manifest.icons!)).toStrictEqual(['16', '32', '48', '128']);
  expect(Object.keys(manifest.action!.default_icon!)).toStrictEqual(['16', '20', '24', '32', '48']);
  expect(manifest.host_permissions ?? []).toStrictEqual([]);
  expect(manifest.web_accessible_resources ?? []).toStrictEqual([]);
  expect(manifest.content_scripts!).toHaveLength(2);
  const script = (world: string) => manifest.content_scripts!.find(entry => entry.world === world)!;
  expect(script('MAIN').run_at).toBe('document_start');
  expect(script('ISOLATED').run_at).toBe('document_idle');
  for (const entry of manifest.content_scripts!) {
    expect(entry.matches).toStrictEqual(['https://lawplatform.chinaunicom.cn/web/*']);
    expect(entry.js).toHaveLength(1);
  }
  const files = new Set([
    'manifest.json',
    'icons/icon.svg',
    'LICENSE',
    'THIRD-PARTY-NOTICES.txt',
    'REACT-LICENSE.txt',
    'icons/LUCIDE-LICENSE.txt',
    ...Object.values(manifest.icons!),
    ...Object.values(manifest.action!.default_icon!),
    manifest.background!.service_worker,
    ...manifest.content_scripts!.flatMap(entry => entry.js),
  ]);
  expect(Object.keys(zip.files).sort()).toEqual([...files].map(path => `uni-law/${path}`).sort());
});
