import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'dist');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('Use Windows x64 and x64 Node.js to package the native desktop integration.');
}

// Include only runtime files. Keep tests, developer profiles and local backups out of app.asar.
const [bundle] = await packager({
  dir: root,
  out,
  name: pkg.productName,
  platform: 'win32',
  arch: 'x64',
  icon: join(root, 'assets', 'icon.ico'),
  overwrite: true,
  asar: { unpack: '**/*.node' },
  ignore: [
    /^\/(?!(?:assets|src|node_modules)(?:\/|$)|(?:package\.json|main\.js|preload\.js|ddl\.js|storage\.js|win32\.js|window-bounds\.js)$)/,
    /^\/src\/(?!(?:index\.html|styles\.css|app\.js|agenda\.js|shared\.js)$)/,
    /^\/assets\/(?!(?:ddl-snapshot\.json|icon\.ico|icon\.png|tray(?:\/(?:[1-9]|[12]\d|3[01])\.ico)?)$)/,
  ],
  // Optional local cache of the official Electron ZIP for offline builds.
  electronZipDir: process.env.ELECTRON_ZIP_DIR || undefined,
});

// Electron already ships LICENSE and LICENSES.chromium.html at the bundle root.
await copyFile(join(root, 'LICENSE'), join(bundle, 'LICENSE-DeskCalendar.txt'));
await copyFile(join(root, 'THIRD_PARTY_NOTICES.md'), join(bundle, 'THIRD_PARTY_NOTICES.md'));
await copyFile(join(root, 'docs', 'quick-start.txt'), join(bundle, 'README.txt'));
const licenses = {
  'js-yaml': 'js-yaml/LICENSE',
  argparse: 'argparse/LICENSE',
  koffi: 'koffi/LICENSE.txt',
  'node-addon-api': 'koffi/vendor/node-addon-api/LICENSE.md',
  'node-api-headers': 'koffi/vendor/node-api-headers/LICENSE',
};
await mkdir(join(bundle, 'licenses'), { recursive: true });
for (const [name, file] of Object.entries(licenses)) {
  await copyFile(join(root, 'node_modules', file), join(bundle, 'licenses', name + '.txt'));
}
await access(join(bundle, 'resources', 'app.asar'));
await access(join(bundle, 'resources', 'app.asar.unpacked', 'node_modules', '@koromix', 'koffi-win32-x64', 'win32_x64', 'koffi.node'));
console.log('Windows x64 bundle:', bundle);

if (process.argv.includes('--release')) {
  const archive = join(out, pkg.productName + '-v' + pkg.version + '-win-x64.zip');
  execFileSync('tar.exe', ['-a', '-cf', archive, '-C', out, basename(bundle)], { stdio: 'inherit' });
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(archive)) hash.update(chunk);
  const line = hash.digest('hex') + '  ' + basename(archive) + '\n';
  await writeFile(archive + '.sha256', line);
  console.log(line.trimEnd());
}
