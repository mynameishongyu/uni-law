import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import JSZip from 'jszip';

type Manifest = {
  icons: Record<string, string>;
  action: { default_icon: Record<string, string> };
  content_scripts: Array<{ js: string[]; css?: string[] }>;
  background: { service_worker: string };
};
function runtimeFiles(manifest: Manifest) {
  const files = new Set([
    'manifest.json',
    'LICENSE',
    'REACT-LICENSE.txt',
    'THIRD-PARTY-NOTICES.txt',
    'icons/icon.svg',
    'icons/LUCIDE-LICENSE.txt',
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon),
    ...manifest.content_scripts.flatMap(entry => [...entry.js, ...(entry.css || [])]),
    manifest.background.service_worker,
  ]);
  return [...files].sort();
}

function readSource(root: string, name: string) {
  if (name.includes('\\') || name.split('/').includes('..')) {
    throw new Error(`无效的扩展路径 ${name}`);
  }
  const source = resolve(root, name);
  if (relative(root, realpathSync(source)).split(sep).join('/') !== name || !statSync(source).isFile()) {
    throw new Error(`无效的扩展文件 ${name}`);
  }
  return readFileSync(source);
}

export async function build(directory: string) {
  const root = realpathSync(directory);
  const output = join(root, '.output/chrome-mv3');
  const manifest = JSON.parse(readSource(output, 'manifest.json').toString('utf8'));
  if (typeof manifest.version !== 'string' || !/^\d+(\.\d+){0,3}$/.test(manifest.version)) {
    throw new Error('无效的扩展版本号');
  }

  const zip = new JSZip();
  for (const name of runtimeFiles(manifest)) {
    // 固定时间、权限和文件顺序，让同一份源码的构建结果可复现。
    zip.file(`uni-law/${name}`, readSource(name === 'LICENSE' ? root : output, name), {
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
