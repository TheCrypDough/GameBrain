import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const managed = '# Managed by the GameBrain Omarchy installer.';
const here = new URL('./', import.meta.url);
const unit = 'gamebrain.service';
const desktopId = 'com.github.TheCrypDough.GameBrain.desktop';

async function currentFile(path) {
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.uid !== process.getuid()) throw new Error(`Use an owner-controlled regular file at ${path}.`);
    return info;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

async function allowManagedFile(path) {
  if (await currentFile(path) && (await readFile(path, 'utf8')).split(/\r?\n/u, 1)[0] !== managed) {
    throw new Error(`Preserving your existing file at ${path}. Move that file before reinstalling, or transfer service customizations to a systemd override.`);
  }
}

async function writeManaged(path, content, mode) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, content, { mode, flag: 'wx' });
  try {
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary);
    throw error;
  }
}

async function createOnce(path, content) {
  try {
    await writeFile(path, content, { mode: 0o600, flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}

function environmentValue(value) {
  if (/[\r\n]/u.test(value)) throw new Error('Use single-line installation paths.');
  return `"${value.replace(/[\\"]/gu, '\\$&')}"`;
}

function desktopArgument(value) {
  return `"${value.replace(/%/gu, '%%').replace(/["`$\\]/gu, '\\$&').replace(/\\/gu, '\\\\')}"`;
}

function systemctl(...args) {
  execFileSync('systemctl', ['--user', ...args], { stdio: 'inherit', timeout: 30_000 });
}

async function install() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== '--start')) {
    throw new Error('Usage: npm run setup:omarchy -- [--start]');
  }
  if (process.platform !== 'linux' || process.getuid() === 0 || Number(process.versions.node.split('.')[0]) < 24) {
    throw new Error('Run setup on Linux with native Node.js 24 or later as your regular user.');
  }
  const config = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  const data = process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
  if (!isAbsolute(config) || !isAbsolute(data)) throw new Error('XDG_CONFIG_HOME and XDG_DATA_HOME must be absolute paths.');
  const settings = join(config, 'gamebrain');
  const userUnits = join(config, 'systemd', 'user');
  const applications = join(data, 'applications');
  const desktopFile = join(applications, desktopId);
  const runtimeFile = join(settings, 'runtime.env');
  const settingsFile = join(settings, 'studio.env');
  const unitFile = join(userUnits, unit);
  const key = join(settings, 'studio.key');
  await Promise.all([allowManagedFile(unitFile), allowManagedFile(runtimeFile), allowManagedFile(desktopFile), currentFile(settingsFile)]);
  await mkdir(settings, { recursive: true, mode: 0o700 });
  await mkdir(userUnits, { recursive: true });
  await createOnce(key, `${randomBytes(32).toString('base64url')}\n`);
  const keyInfo = await currentFile(key);
  if (!keyInfo || keyInfo.mode & 0o077) throw new Error(`Use an owner-only key file at ${key} with permissions 0600.`);
  const accessKey = (await readFile(key, 'utf8')).replace(/\r?\n$/u, '');
  if (accessKey.length < 20 || accessKey.length > 256 || /[\r\n\x00]/u.test(accessKey)) {
    throw new Error(`Use a single 20–256 character Studio access key in ${key}.`);
  }
  const entry = fileURLToPath(new URL('../../src/studio-server.mjs', here));
  const runtime = `${managed}\nGAMEBRAIN_NODE=${environmentValue(process.execPath)}\nGAMEBRAIN_ENTRYPOINT=${environmentValue(entry)}\n`;
  const opener = fileURLToPath(new URL('open-studio.mjs', here));
  const desktop = `${managed}
[Desktop Entry]
Type=Application
Name=GameBrain Studio
Comment=Open the local GameBrain workspace
Exec=${desktopArgument(process.execPath)} ${desktopArgument(opener)}
Icon=applications-development
Terminal=false
Categories=Development;
`;
  const [sample, service] = await Promise.all([readFile(new URL('studio.env.example', here)), readFile(new URL(unit, here), 'utf8')]);
  await createOnce(settingsFile, sample);
  await writeManaged(runtimeFile, runtime, 0o600);
  await writeManaged(unitFile, service.replace(/\r\n/gu, '\n'), 0o644);
  await mkdir(applications, { recursive: true });
  await writeManaged(desktopFile, desktop, 0o644);
  systemctl('daemon-reload');
  if (args[0] === '--start') {
    const loadedUnit = execFileSync('systemctl', ['--user', 'show', '--property=FragmentPath', '--value', unit],
      { encoding: 'utf8', timeout: 5000 }).trim();
    if (!loadedUnit || await realpath(loadedUnit) !== await realpath(unitFile)) {
      throw new Error('The user systemd manager uses a different config directory. Load the installed unit before starting GameBrain.');
    }
    systemctl('enable', '--now', unit);
  }
  console.log(`Studio settings: ${settingsFile}\nStudio access key file: ${key}`);
  console.log('Open GameBrain Studio from your apps menu.');
  if (!args.length) console.log(`To also start at login, run systemctl --user enable --now ${unit}.`);
}

try {
  await install();
} catch (error) {
  console.error(`GameBrain setup: ${error.message}`);
  process.exitCode = 1;
}
