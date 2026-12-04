import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const compose = ['compose', '-p', 'chave_mestra_acceptance', '-f', 'compose.test.yml'];
const run = (command, args, cwd = root) => {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  return result.status ?? 1;
};
let status = 1;
try {
  const started = run('docker', [...compose, 'up', '--build', '-d', '--wait', '--wait-timeout', '180']);
  if (started === 0) {
    status = run(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)], fileURLToPath(new URL('../frontend/', import.meta.url)));
  }
} finally {
  const stopped = run('docker', [...compose, 'down', '--volumes']);
  if (stopped !== 0) status = stopped;
}
process.exitCode = status;
