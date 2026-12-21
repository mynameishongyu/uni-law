'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const JSZip = require('jszip');

const files = [
  'LICENSE', 'icons/LUCIDE-LICENSE.txt', 'icons/icon.svg', 'icons/16.png', 'icons/32.png',
  'src/content/main.js', 'src/background/worker.js', 'src/background/commands/list.js',
];

function fixture(t) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'uni-law-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of [...files, 'README.md', 'node_modules/tool/index.js', 'src/background/types.d.ts']) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), name);
  }
  const manifest = {
    version: '2.3.4',
    icons: { 16: 'icons/16.png' },
    action: { default_icon: { 32: 'icons/32.png' } },
    content_scripts: [{ js: ['src/content/main.js'] }],
    background: { service_worker: 'src/background/worker.js' },
  };
  const save = () => writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest));
  save();
  return { root, manifest, save };
}

test('安装包只包含运行文件和许可，包含嵌套的后台脚本，重复构建结果相同', async t => {
  const { build } = await import('../../scripts/package.mjs');
  const { root } = fixture(t);
  const path = await build(root);
  assert.equal(path, join(root, 'dist', 'uni-law-2.3.4.zip'));
  const bytes = readFileSync(path);
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const names = [...files, 'manifest.json'].sort();
  assert.deepEqual(Object.keys(zip.files), names.map(name => 'uni-law/' + name));
  for (const name of names) {
    assert.deepEqual(await zip.file('uni-law/' + name).async('nodebuffer'), readFileSync(join(root, name)));
  }
  assert.deepEqual(readFileSync(await build(root)), bytes);
});

test('拒绝越界路径和无效版本，打包失败保留已有 ZIP', async t => {
  const { build } = await import('../../scripts/package.mjs');
  const { root, manifest, save } = fixture(t);
  const path = await build(root);
  const original = readFileSync(path);
  manifest.icons[16] = '../outside.png';
  save();
  await assert.rejects(build(root), /无效的扩展路径/);
  manifest.version = '../invalid';
  save();
  await assert.rejects(build(root), /无效的扩展版本号/);
  assert.deepEqual(readFileSync(path), original);
});
