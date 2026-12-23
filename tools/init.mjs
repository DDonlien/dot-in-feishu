// Local bootstrap only. The pairing tests import the SDK even in Webhook mode.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';

const root = new URL('../', import.meta.url);
if (process.argv.length !== 2) throw Error('Usage: node tools/init.mjs (no credentials or arguments)');
if (Number(process.versions.node.split('.')[0]) < 24) throw Error('Use Node.js 24 with npm.');

function run(command, args, cwd = root) {
  const child = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (child.error) throw child.error;
  if (child.status !== 0) process.exit(child.status ?? 1);
}

if (existsSync(new URL('SHA256SUMS', root))) run(process.execPath, ['tools/verify.mjs']);
const windows = process.platform === 'win32';
const npmCli = join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
if (windows && !existsSync(npmCli)) {
  throw Error('Bundled npm unavailable. Use the manual npm ci commands in DEPLOY.md.');
}
for (const project of ['bridge', 'site']) {
  console.log('Installing locked dependencies for', project);
  const args = ['ci', '--ignore-scripts', '--include=dev', '--include=optional', '--no-audit', '--no-fund', '--prefer-offline'];
  run(windows ? process.execPath : 'npm', windows ? [npmCli, ...args] : args, new URL(project + '/', root));
}
run(process.execPath, ['tools/setup.mjs', '--verify', '--build']);
console.log('Local checks and build passed. No deployment or chat messages sent.');
console.log('Next: DEPLOY.md → feishu/README.md → dot/SETUP.md. Live acceptance is still required.');
