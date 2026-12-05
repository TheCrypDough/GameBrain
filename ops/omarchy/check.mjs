import { spawnSync } from 'node:child_process';
import { lstat, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { desktopId, studioUrl, unit } from './desktop-runtime.mjs';

function command(file, args) {
  return spawnSync(file, args, { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 });
}

async function ownedFile(path, uid, privateFile = false) {
  const file = await lstat(path).catch(() => null);
  return Boolean(file?.isFile() && file.uid === uid && (!privateFile || (file.mode & 0o077) === 0));
}

async function installedUnit(config, path, uid) {
  if (!path || !isAbsolute(path)) return false;
  const expected = join(config, 'systemd', 'user', unit);
  if (!await ownedFile(expected, uid)) return false;
  const resolved = await Promise.all([realpath(expected), realpath(path)]).catch(() => []);
  return resolved.length === 2 && resolved[0] === resolved[1];
}

async function probe(url, options) {
  return fetch(url, { ...options, redirect: 'manual', signal: AbortSignal.timeout(3000) })
    .then(async response => {
      await response.body?.cancel();
      return { status: response.status, location: response.headers.get('location') };
    }).catch(() => null);
}

function redirectsToSignIn(response) {
  return response?.status === 303 && response.location === '/studio/sign-in';
}

async function check(privateOrigin) {
  let passed = true;
  function report(ok, name, detail) {
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${detail}`);
    passed &&= ok;
  }

  const linuxUser = process.platform === 'linux' && process.getuid() !== 0;
  const supportedHost = linuxUser && process.arch === 'x64';
  report(supportedHost, 'Linux host', supportedHost ? 'x86-64 Linux, regular user.' :
    `${process.platform}/${process.arch}. Run as a regular user on x86-64 Omarchy.`);
  report(Number(process.versions.node.split('.')[0]) >= 24, 'Node.js', process.versions.node);
  if (!linuxUser) return false;

  const isolation = command('systemd-detect-virt', ['--container']);
  const native = isolation.status === 1 && isolation.stdout?.trim() === 'none';
  report(native, 'Native Linux session', native ? 'No container or WSL detected.' :
    'Run from the installed Omarchy system. A container, WSL or an unavailable systemd detector cannot qualify this check.');

  const packageQuery = command('pacman', ['-Q', 'omarchy']);
  const version = packageQuery.status === 0 &&
    /^omarchy (\d+\.\d+\.\d+(?:[a-z0-9.]*))-\d+(?:\.\d+)*$/u.exec(packageQuery.stdout.trim())?.[1];
  const supportedVersion = version && /^4\.[56]\.\d+$/u.test(version);
  const channel = command('omarchy-version-channel', []);
  const stable = channel.status === 0 && channel.stdout.trim() === 'stable';
  const supportedPackage = supportedVersion && stable;
  report(Boolean(supportedPackage), 'Omarchy stable package', supportedPackage
    ? `${version} (${version.startsWith('4.6.') ? 'primary' : 'compatibility'} target)`
    : `${version ? `Found ${version}. ` : ''}Use an installed stable Omarchy 4.6.x or 4.5.x package.`);

  const config = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  const data = process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
  if (!isAbsolute(config) || !isAbsolute(data)) {
    report(false, 'Desktop paths', 'Use absolute XDG_CONFIG_HOME and XDG_DATA_HOME paths.');
    return false;
  }

  const uid = process.getuid();
  const [desktop, privateKey] = await Promise.all([
    ownedFile(join(data, 'applications', desktopId), uid),
    ownedFile(join(config, 'gamebrain', 'studio.key'), uid, true)
  ]);
  report(desktop, 'Studio app entry', desktop ? 'Installed for this user.' : 'Run npm run setup:omarchy.');
  report(privateKey, 'Studio key file', privateKey ? 'Owner-only permissions.' : 'Setup requires an owner-only regular key file.');

  const service = command('systemctl', ['--user', 'show', '--property=ActiveState,MainPID,FragmentPath', unit]);
  const properties = new Map((service.stdout ?? '').trim().split('\n').map(line => line.split(/=(.*)/su, 2)));
  const active = service.status === 0 && properties.get('ActiveState') === 'active' &&
    await installedUnit(config, properties.get('FragmentPath'), uid);
  report(active, 'Studio user service', active ? 'Active from this user’s systemd configuration.' :
    'Open GameBrain Studio or check journalctl --user -u gamebrain.service -n 50.');
  const url = active ? await studioUrl(process.env.XDG_RUNTIME_DIR, properties.get('MainPID')).catch(() => null) : null;
  const signIn = url && redirectsToSignIn(await probe(url));
  report(signIn, 'Local sign-in', signIn ? 'Running on loopback at the service’s recorded port.' :
    'The active service must expose the private Studio sign-in.');
  if (privateOrigin && process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    report(false, 'Private HTTPS sign-in', 'Unset NODE_TLS_REJECT_UNAUTHORIZED to check the relay’s certificate.');
  } else if (privateOrigin) {
    const landing = await probe(new URL('/studio', privateOrigin));
    const privateSignIn = redirectsToSignIn(landing);
    report(privateSignIn, 'Private HTTPS sign-in', privateSignIn
      ? 'Trusted TLS and anonymous access redirects to Studio sign-in.'
      : landing ? `Expected a redirect to Studio sign-in (received HTTP ${landing.status}).`
        : 'Check the relay address, network access and trusted TLS certificate.');
    if (privateSignIn) {
      const projects = new URL('/studio/projects', privateOrigin);
      const sameOrigin = await probe(projects, { method: 'POST', headers: { Origin: privateOrigin } });
      const foreignOrigin = await probe(projects, { method: 'POST', headers: { Origin: 'null' } });
      const preservesOrigin = sameOrigin?.status === 401 && foreignOrigin?.status === 403;
      report(preservesOrigin, 'Private HTTPS forms', preservesOrigin
        ? 'The relay preserves the Studio host and browser origin. Writes require sign-in.'
        : `Preserve the original Host and Origin headers. Expected 401 and 403, received ${sameOrigin?.status ?? 'no response'} and ${foreignOrigin?.status ?? 'no response'}.`);
    }
  }
  return passed;
}

const args = process.argv.slice(2);
const address = args.length === 2 && args[0] === '--private-origin' ? URL.parse(args[1]) : null;
const privateOrigin = address?.protocol === 'https:' && [address.origin, `${address.origin}/`].includes(args[1])
  ? address.origin : undefined;
if (args.length && !privateOrigin) {
  console.error('Usage: npm run check:omarchy -- [--private-origin https://studio.example.com]');
  process.exitCode = 1;
} else {
  try {
    if (await check(privateOrigin)) console.log('Host checks passed. Verify the desktop launch, a real mission and a second device in the native acceptance issue.');
    else process.exitCode = 1;
  } catch {
    console.error('GameBrain could not complete the host checks.');
    process.exitCode = 1;
  }
}
