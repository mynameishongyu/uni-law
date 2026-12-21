'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const JSZip = require('jszip');
const { version } = require('../../package.json');

test('生产 ZIP 只包含预期入口，保持 MV3、站点范围、权限和图标', async () => {
  const file = join(__dirname, '../../dist', 'uni-law-' + version + '.zip');
  const zip = await JSZip.loadAsync(readFileSync(file), { checkCRC32: true });
  const manifest = JSON.parse(await zip.file('uni-law/manifest.json').async('string'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, version);
  assert.equal(manifest.background.service_worker, 'src/background/worker.js', '原地升级须保留后台注册地址');
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.deepEqual(Object.keys(manifest.icons), ['16', '32', '48', '128']);
  assert.deepEqual(Object.keys(manifest.action.default_icon), ['16', '20', '24', '32', '48']);
  assert.deepEqual(manifest.host_permissions ?? [], []);
  assert.deepEqual(manifest.web_accessible_resources ?? [], []);
  assert.equal(manifest.content_scripts.length, 2);
  const script = world => manifest.content_scripts.find(entry => entry.world === world);
  assert.equal(script('MAIN').run_at, 'document_start');
  assert.equal(script('ISOLATED').run_at, 'document_idle');
  for (const entry of manifest.content_scripts) {
    assert.deepEqual(entry.matches, ['https://lawplatform.chinaunicom.cn/web/*']);
    assert.equal(entry.js.length, 1);
  }
  for (const path of [
    'LICENSE', 'THIRD-PARTY-NOTICES.txt', 'REACT-LICENSE.txt', 'icons/LUCIDE-LICENSE.txt',
    ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon),
    manifest.background.service_worker, ...manifest.content_scripts.flatMap(entry => entry.js),
  ]) {
    assert.ok(zip.file('uni-law/' + path), '缺少运行文件 ' + path);
  }
});
