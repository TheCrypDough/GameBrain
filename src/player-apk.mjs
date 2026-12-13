import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import yauzl from 'yauzl';

const dataFile = /(?:\.(?:json|bin)|^terrain-credits\.txt)$/u;
const imported = /\.(?:glb|wav|png|svg)$/u;
const mismatch = path => new Error('The player APK does not match the reviewed game at ' + path + '. The APK was not installed.');

async function matchBytes(archive, entry, file) {
  if (!entry || entry.uncompressedSize !== file.bytes) throw mismatch(file.path);
  const hash = createHash('sha256');
  for await (const chunk of await archive.openReadStreamPromise(entry)) hash.update(chunk);
  if (hash.digest('hex') !== file.sha256) throw mismatch(file.path);
}

// Godot compiles scripts/scenes and converts audio, images and 3D models.
// Check the actual reference in the APK rather than trusting a loose file or
// requiring the original source bytes to equal an engine-specific resource.
async function checkReference(archive, assets, path, extension) {
  const entry = assets.get(path + extension);
  if (!entry || entry.uncompressedSize > 16 * 1024) throw mismatch(path);
  const chunks = [];
  for await (const chunk of await archive.openReadStreamPromise(entry)) chunks.push(chunk);
  const paths = [...Buffer.concat(chunks).toString('utf8').matchAll(/^path="res:\/\/([^"\r\n]+)"/gmu)];
  if (paths.length !== 1) throw mismatch(path);
  const target = paths[0][1];
  const matches = extension === '.import' ? posix.dirname(target) === '.godot/imported' &&
    posix.basename(target).startsWith(posix.basename(path) + '-') &&
    target.endsWith(path.endsWith('.glb') ? '.scn' : path.endsWith('.wav') ? '.sample' : '.ctex')
    : path.endsWith('.gd') ? target === path + 'c'
      : target.startsWith('.godot/exported/') && target.endsWith('-' + posix.basename(path, '.tscn') + '.scn');
  if (!matches || !assets.get(target)?.uncompressedSize) throw mismatch(path);
}

// Only the private player's fixed runtimes have this resource contract.
// "files" was fingerprinted before the editor ran, against the approved plan.
export async function verifyPlayerApk(apk, files) {
  if (!files?.some(file => ['story.json', 'launch.json', 'flight-course.json'].includes(file.path))) {
    throw new Error('Missing the reviewed Android player source.');
  }
  const archive = await yauzl.openPromise(apk, { autoClose: false, strictFileNames: true });
  try {
    const assets = new Map();
    if (archive.entryCount > 32_768) throw mismatch('assets');
    for await (const entry of archive.eachEntry()) {
      if (!entry.fileName.startsWith('assets/')) continue;
      const name = entry.fileName.slice(7);
      if (assets.has(name) || entry.isEncrypted()) throw mismatch(name);
      assets.set(name, entry);
    }
    if (!assets.get('project.binary')?.uncompressedSize) throw mismatch('project.binary');
    const expected = new Set(files.map(file => file.path));
    for (const name of assets.keys()) {
      if (dataFile.test(name) && !name.startsWith('.godot/') && !expected.has(name)) throw mismatch(name);
    }
    for (const file of files) {
      const { path } = file;
      if (dataFile.test(path) || /\.gdshader(?:inc)?$/u.test(path)) {
        await matchBytes(archive, assets.get(path), file);
      } else if (imported.test(path)) {
        await checkReference(archive, assets, path, '.import');
      } else if (path !== 'smoke.gd' && /\.(?:gd|tscn)$/u.test(path)) {
        if (assets.has(path + '.remap')) await checkReference(archive, assets, path, '.remap');
        else await matchBytes(archive, assets.get(path), file);
      }
    }
  } finally {
    archive.close();
  }
}
