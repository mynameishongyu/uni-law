import {
  globSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync,
  rmSync, statSync, writeFileSync,
} from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import JSZip from 'jszip';

function runtimeFiles(root, manifest) {
  const files = new Set([
    'manifest.json', 'LICENSE', 'icons/icon.svg', 'icons/LUCIDE-LICENSE.txt',
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon),
    ...manifest.content_scripts.flatMap(entry => entry.js),
    manifest.background.service_worker,
  ]);
  // 清单只列出后台入口，importScripts 加载的模块也要随包发布。
  for (const name of globSync('src/background/**/*.js', { cwd: root })) {
    files.add(name.split(sep).join('/'));
  }
  return [...files].sort();
}

function readSource(root, name) {
  if (name.includes('\\') || name.split('/').includes('..')) {
    throw new Error(`无效的扩展路径 ${name}`);
  }
  const source = resolve(root, name);
  if (relative(root, realpathSync(source)).split(sep).join('/') !== name || !statSync(source).isFile()) {
    throw new Error(`无效的扩展文件 ${name}`);
  }
  return readFileSync(source);
}

export async function build(directory) {
  const root = realpathSync(directory);
  const manifest = JSON.parse(readSource(root, 'manifest.json'));
  if (typeof manifest.version !== 'string' || !/^\d+(\.\d+){0,3}$/.test(manifest.version)) {
    throw new Error('无效的扩展版本号');
  }

  const zip = new JSZip();
  for (const name of runtimeFiles(root, manifest)) {
    // 固定时间、权限和文件顺序，让同一份源码的构建结果可复现。
    zip.file(`uni-law/${name}`, readSource(root, name), {
      createFolders: false,
      date: new Date('1980-01-01T00:00:00Z'),
      unixPermissions: 0o100644,
    });
  }
  const bytes = await zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX', compression: 'DEFLATE' });
  const dist = join(root, 'dist');
  const dest = join(dist, `uni-law-${manifest.version}.zip`);
  mkdirSync(dist, { recursive: true });
  const temp = mkdtempSync(join(dist, '.build-'));
  try {
    const file = join(temp, 'package.zip');
    writeFileSync(file, bytes);
    await JSZip.loadAsync(readFileSync(file), { checkCRC32: true });
    renameSync(file, dest);
    return dest;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

if (import.meta.main) console.log(await build(resolve(import.meta.dirname, '..')));
