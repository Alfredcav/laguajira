const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const UI_DIR = path.join(ROOT_DIR, 'admin-dashboard');
const UI_NODE_MODULES = path.join(UI_DIR, 'node_modules');
const VITE_BIN = path.join(UI_NODE_MODULES, 'vite');
const UI_LOCK_FILE = path.join(UI_DIR, 'package-lock.json');
const UI_INSTALLED_LOCK = path.join(UI_NODE_MODULES, '.package-lock.json');
const LOCK_STAMP_FILE = path.join(UI_NODE_MODULES, '.deps-lock.sha256');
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

function computeLockFingerprint() {
  if (!fs.existsSync(UI_LOCK_FILE)) return null;
  const content = fs.readFileSync(UI_LOCK_FILE);
  return crypto
    .createHash('sha256')
    .update(`${process.platform}:${process.arch}\n`)
    .update(content)
    .digest('hex');
}

function writeLockStamp(fingerprint) {
  if (!fingerprint || !fs.existsSync(UI_NODE_MODULES)) return;
  try {
    fs.writeFileSync(LOCK_STAMP_FILE, `${fingerprint}\n`, 'utf8');
  } catch {
    // No bloquear compilación si no se puede escribir la marca de caché
  }
}

function shouldInstallFrontendDeps(lockFingerprint) {
  if (process.env.TPV_FORCE_UI_INSTALL === '1') {
    return { install: true, reason: 'TPV_FORCE_UI_INSTALL=1' };
  }
  if (!fs.existsSync(VITE_BIN)) {
    return { install: true, reason: 'dependencias del frontend no instaladas' };
  }
  if (!lockFingerprint) {
    return { install: false, reason: 'sin package-lock.json y vite disponible' };
  }
  if (fs.existsSync(LOCK_STAMP_FILE)) {
    const saved = fs.readFileSync(LOCK_STAMP_FILE, 'utf8').trim();
    if (saved === lockFingerprint) {
      return { install: false, reason: 'package-lock.json sin cambios' };
    }
    return { install: true, reason: 'cambios detectados en admin-dashboard/package-lock.json' };
  }
  if (fs.existsSync(UI_INSTALLED_LOCK)) {
    const lockMtime = fs.statSync(UI_LOCK_FILE).mtimeMs;
    const installedMtime = fs.statSync(UI_INSTALLED_LOCK).mtimeMs;
    if (lockMtime <= installedMtime + 1000) {
      writeLockStamp(lockFingerprint);
      return { install: false, reason: 'node_modules sincronizado con package-lock.json' };
    }
  }
  return { install: true, reason: 'sincronización inicial reproducible con package-lock.json' };
}

if (!fs.existsSync(UI_DIR)) {
  console.error('No se encontró la carpeta admin-dashboard.');
  process.exit(1);
}

const lockFingerprint = computeLockFingerprint();
const installCheck = shouldInstallFrontendDeps(lockFingerprint);

if (installCheck.install) {
  const hasLockfile = fs.existsSync(UI_LOCK_FILE);
  const subcommand = hasLockfile ? 'ci' : 'install';
  console.log(
    `Instalando dependencias del frontend (admin-dashboard) con "npm ${subcommand}" (${installCheck.reason})...`
  );
  runNpm(['--prefix', 'admin-dashboard', subcommand, '--include=dev', '--no-audit', '--no-fund']);
  writeLockStamp(lockFingerprint);
} else {
  console.log(`Dependencias del frontend al día (${installCheck.reason}); se omite reinstalación.`);
}

console.log('Compilando interfaz del POS hacia public/...');
runNpm(['--prefix', 'admin-dashboard', 'run', 'build']);

if (!fs.existsSync(PUBLIC_INDEX)) {
  console.error('Error: no se generó public/index.html tras la compilación.');
  process.exit(1);
}
