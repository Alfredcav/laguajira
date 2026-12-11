const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const UI_DIR = path.join(ROOT_DIR, 'admin-dashboard');
const VITE_BIN = path.join(UI_DIR, 'node_modules', 'vite');
const PUBLIC_INDEX = path.join(ROOT_DIR, 'public', 'index.html');

function runNpm(args) {
  const result =
    process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm', ...args], {
          cwd: ROOT_DIR,
          stdio: 'inherit'
        })
      : spawnSync('npm', args, {
          cwd: ROOT_DIR,
          stdio: 'inherit'
        });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

if (!fs.existsSync(UI_DIR)) {
  console.error('No se encontró la carpeta admin-dashboard.');
  process.exit(1);
}

if (!fs.existsSync(VITE_BIN)) {
  console.log('Instalando dependencias del frontend (admin-dashboard)...');
  runNpm(['--prefix', 'admin-dashboard', 'install', '--include=dev', '--no-audit', '--no-fund']);
}

console.log('Compilando interfaz del POS hacia public/...');
runNpm(['--prefix', 'admin-dashboard', 'run', 'build']);

if (!fs.existsSync(PUBLIC_INDEX)) {
  console.error('Error: no se generó public/index.html tras la compilación.');
  process.exit(1);
}
