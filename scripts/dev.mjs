import { spawn } from 'node:child_process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const children = [];

const run = (label, args) => {
  const child = spawn(npm, args, {
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32',
  });
  child.on('exit', (code) => {
    if (code !== 0) console.error(`[dev] ${label} terminó con código ${code}.`);
  });
  children.push(child);
  return child;
};

const shutdown = () => {
  for (const child of children) {
    if (!child.killed) child.kill();
  }
};

process.on('SIGINT', () => {
  shutdown();
  process.exit(0);
});
process.on('SIGTERM', () => {
  shutdown();
  process.exit(0);
});

console.log('[dev] Iniciando API (4000) y web (5173)...');
run('api', ['run', 'dev', '-w', '@sihgem/api']);
run('web', ['run', 'dev', '-w', '@sihgem/web']);
