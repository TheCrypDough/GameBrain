import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import yauzl from 'yauzl';
import { createLibraryFiles } from '../src/library-files.mjs';
import { createNedoIntake } from '../src/nedo-intake.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const run = promisify(execFile);
const blender = process.env.GAMEBRAIN_TEST_BLENDER;
const realRollout = process.env.GAMEBRAIN_TEST_NEDO_ROLLOUT;
const realMetrics = process.env.GAMEBRAIN_TEST_NEDO_METRICS;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function loadZip(bytes) {
  const archive = await promisify(yauzl.fromBuffer)(bytes, { lazyEntries: true });
  const files = new Map();
  try {
    for await (const entry of archive.eachEntry()) {
      const stream = await promisify(archive.openReadStream.bind(archive))(entry);
      const parts = [];
      for await (const part of stream) parts.push(part);
      files.set(entry.fileName, Buffer.concat(parts));
    }
  } finally { archive.close(); }
  return files;
}

const generate = `import json, numpy as np, sys
from pathlib import Path
root = Path(sys.argv[-1])
rest = np.asarray([(0,1,0),(1,1,0),(0,1,1),(0,2,0),(1,2,0),(0,2,1)],dtype=np.float32)
cloth = np.stack([rest, rest + [0,.3,0], rest + [0,.6,0]]).astype('float32')
body = cloth[:, :3] - [0, .8, 0]
fields = dict(positions=cloth, body_positions=body, faces=np.array([[0,2,1],[3,5,4]]), body_faces=np.array([[0,2,1]]),
              component_id=np.array([0,0,0,1,1,1]), face_component_id=np.array([8,9]), saved_steps=np.array([0,10,15]),
              times=np.array([0,1/30,.05]), dt=1/30)
result = dict(status="complete", failure=None, steps=15, total_steps=15, weights="/private/owner/checkpoint")
np.savez(root/"rollout.npz", **fields, metadata_json=json.dumps(result))
np.savez(root/"partial.npz", **fields, metadata_json=json.dumps(dict(result,status="failed",steps=10)))
fields["faces"][0,0] = 99
np.savez(root/"bad-topology.npz", **fields, metadata_json=json.dumps(result))
np.savez(root/"unsupported.npz", **fields, metadata_json=json.dumps(result), object_payload=np.array([{}],dtype=object))
bad_probe = dict(step=10,time=1/30,edge_max=1.08,edge_p99=1.02,body_max_depth_mm=0.1)
last_probe = dict(step=15,time=.05,edge_max=1.07,edge_p99=1.03,body_max_depth_mm=0.2,vt_dropped_last_query=0)
(root/"metrics.jsonl").write_text(json.dumps(bad_probe)+"\\n"+json.dumps(last_probe)+"\\n")
`;

async function verifyBake(root, imported, fixture) {
  const probe = `import bpy, math, numpy as np, sys
from pathlib import Path
scene = bpy.context.scene
end = scene.frame_end
assert end >= 3
cloth = bpy.data.objects['Deforming_Surface']
assert len(cloth.data.vertices) == ${imported.vertices}
assert len(cloth.data.polygons) == ${imported.triangles}
assert len(cloth.data.shape_keys.key_blocks) == ${imported.sourceFrames}
assert len([o for o in scene.objects if o.type == 'MESH']) == ${imported.colliderVertices ? 2 : 1}
def coordinates(scene, obj, frame):
    scene.frame_set(int(frame), subframe=frame%1)
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    return [tuple(v.co) for v in mesh.vertices]
initial, final = (coordinates(scene, cloth, frame) for frame in (1,end))
assert initial != final
def equal_vertices(actual, expected):
    return len(actual) == len(expected) and all(
        math.isclose(a,b,abs_tol=.00002) for x,y in zip(actual,expected) for a,b in zip(x,y))
with np.load(sys.argv[-2], allow_pickle=False) as source:
    for actual, index in ((initial,0),(final,-1)):
        expected = [(x,-z,y) for x,y,z in source["positions"][index]]
        assert equal_vertices(actual, expected), index
${fixture ? `assert [v.value for v in cloth.data.attributes['nedo_component'].data] == [0,0,0,1,1,1]
assert [v.value for v in cloth.data.attributes['nedo_face_component'].data] == [8,9]
assert math.isclose(initial[0][2],1,abs_tol=1e-6) and math.isclose(final[0][2],1.6,abs_tol=1e-6), (initial[0],final[0])
assert math.isclose(coordinates(scene,cloth,3)[0][2],1.3,abs_tol=1e-6)
intermediate = coordinates(scene,cloth,3.5)[0][2]
assert math.isclose(intermediate,1.45,abs_tol=1e-5), intermediate` : ''}
cache = Path(sys.argv[-1])
fps, fps_base = scene.render.fps, scene.render.fps_base
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps, scene.render.fps_base = fps, fps_base
bpy.ops.wm.alembic_import(filepath=str(cache), as_background_job=False)
cloth = bpy.data.objects['Deforming_Surface']
for modifier in cloth.modifiers:
    if modifier.type == 'MESH_SEQUENCE_CACHE':
        modifier.use_vertex_interpolation = True
${fixture ? `assert math.isclose(coordinates(scene,cloth,3.5)[0][2],1.45,abs_tol=1e-5)` : ''}
for expected, frame in ((initial,1),(final,end)):
    actual = coordinates(scene, cloth, frame)
    assert equal_vertices(actual, expected), frame
print("GameBrain Alembic vertex verification passed")`;
  const { stdout } = await run(blender, ['--background', '--disable-autoexec', join(root, 'deformation.blend'),
    '--python-exit-code', '1', '--python-expr', probe, '--', join(root, 'verified-rollout.npz'), join(root, 'deformation.abc')], { timeout: 30_000 });
  assert.match(stdout, /GameBrain Alembic vertex verification passed/u);
}

async function checkImport(t, { providerRun = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-nedo-test-'));
  const library = join(root, 'library');
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: library });
  const nedo = createNedoIntake({ scratchRoot, blender });
  const key = 'deformation-private-verification-key';
  const server = createStudioServer({ store, accessKey: key, nedo, libraryFiles });
  let browser;
  t.after(async () => {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  if (!providerRun) await run(blender, ['--background', '--factory-startup', '--python-exit-code', '1',
    '--python-expr', generate, '--', root], { timeout: 30_000 });
  const [rollout, metrics] = await Promise.all([
    readFile(providerRun ? realRollout : join(root, 'rollout.npz')), readFile(providerRun ? realMetrics : join(root, 'metrics.jsonl'))
  ]);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const fields = { title: 'Cloth take', credit: providerRun ? 'NeDO procedural cloth reference' : 'Original test mesh', rights: 'Private test import' };
  let cookie = '';
  function send(path, body, { anonymous = false, from = origin } = {}) {
    return fetch(origin + path, { method: body ? 'POST' : 'GET', body, redirect: 'manual',
      headers: { Origin: from, Cookie: anonymous ? '' : cookie } });
  }
  cookie = (await send('/studio/sign-in', new URLSearchParams({ key }))).headers.get('set-cookie').split(';')[0];
  const project = store.createProject({ title: 'Physics stage', media: 'film', creator: 'Studio', description: 'Cloth cache playback' });
  const content = `/studio/projects/${project}/content`;
  const path = content + '/deformation';
  function form(source = rollout, log = metrics) {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.set(key, value);
    body.set('rollout', new Blob([source]), 'rollout.npz');
    body.set('metrics', new Blob([log]), 'metrics.jsonl');
    return body;
  }
  if (!providerRun) {
    assert.equal((await send(path, form(), { anonymous: true })).status, 401);
    assert.equal((await send(path, form(), { from: 'https://foreign.example' })).status, 403);
    for (const filename of ['partial.npz', 'bad-topology.npz', 'unsupported.npz']) {
      assert.equal((await send(path, form(await readFile(join(root, filename))))).status, 422, filename);
    }
    assert.equal((await send(path, form(rollout, Buffer.from(metrics.toString().split('\n')[0])))).status, 422);
    assert.deepEqual(store.library.nedoRuns(project), []);
  }
  let anchor;
  if (chrome && !providerRun) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + content);
    await page.getByRole('link', { name: 'Cloth and deformation' }).click();
    await page.getByLabel('Deformation title').fill(fields.title);
    await page.getByLabel('Source credit').fill(fields.credit);
    await page.getByLabel('Usage rights').fill(fields.rights);
    await page.getByLabel('NeDO rollout').setInputFiles({ name: 'rollout.npz', mimeType: 'application/octet-stream', buffer: rollout });
    await page.getByLabel('Solver measurements').setInputFiles({ name: 'metrics.jsonl', mimeType: 'application/x-ndjson', buffer: metrics });
    await page.getByRole('button', { name: 'Import and pin in Library' }).click();
    await page.getByRole('link', { name: 'Download Alembic kit' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    anchor = new URL(page.url()).hash;
  } else {
    const response = await send(path, form());
    assert.equal(response.status, 303, await response.text());
    anchor = new URL(response.headers.get('location'), origin).hash;
  }
  const [imported] = store.library.nedoRuns(project);
  const { receipt } = imported;
  assert.equal(anchor, '#nedo-' + imported.id);
  assert.equal(receipt.rolloutSha256, sha256(rollout));
  assert.equal(receipt.metricsSha256, sha256(metrics));
  assert.equal(store.library.version(imported.asset_id, imported.id).rights, fields.rights);
  if (providerRun) {
    t.diagnostic(JSON.stringify(receipt));
    assert.ok(receipt.measurements.checkpoints > 1);
  } else {
    assert.equal(receipt.durationSeconds, .05);
    assert.equal(receipt.alembicFrames, 4);
    assert.equal(receipt.alembicFrameIntervalSeconds, 1 / 60);
    assert.deepEqual(receipt.measurements, { checkpoints: 2, edgeStretchP99: 1.03, edgeStretchMax: 1.08,
      bodyMaxDepthMm: .2, vertexTriangleCandidatesDropped: 0 });
    assert.equal((await send(path, form())).headers.get('location'), path + anchor);
    assert.equal((await readdir(library)).length, 2);
    assert.deepEqual(await readdir(scratchRoot), []);
  }
  function get(asset, version, options) {
    return send(`/studio/library/assets/${asset}/versions/${version}/download`, undefined, options);
  }
  assert.equal((await get(imported.kit_asset, imported.kit_version, { anonymous: true })).status, 401);
  const kit = await loadZip(Buffer.from(await (await get(imported.kit_asset, imported.kit_version)).arrayBuffer()));
  assert.deepEqual([...kit.keys()].sort(), ['deformation.abc', 'deformation.json', 'metrics.jsonl', 'rollout.npz']);
  assert.deepEqual(kit.get('rollout.npz'), rollout);
  assert.deepEqual(kit.get('metrics.jsonl'), metrics);
  assert.deepEqual(JSON.parse(kit.get('deformation.json')), receipt);
  assert.doesNotMatch(JSON.stringify(receipt), /private\/owner/u);
  const sceneBytes = Buffer.from(await (await get(imported.asset_id, imported.id)).arrayBuffer());
  await Promise.all([writeFile(join(root, 'deformation.blend'), sceneBytes), writeFile(join(root, 'deformation.abc'), kit.get('deformation.abc')),
    writeFile(join(root, 'verified-rollout.npz'), kit.get('rollout.npz'))]);
  await verifyBake(root, receipt, !providerRun);
}

test('Studio pins a verified NeDO archive, editable Blender samples and a replayable Alembic cache', {
  timeout: 120_000, skip: !blender && 'Set native Blender with Alembic.'
}, checkImport);

test('imports and replays the actual NeDO CUDA rollout in Blender and Alembic', {
  timeout: 120_000, skip: (!blender || !realRollout || !realMetrics) && 'Set native Blender and matching outputs from a completed CUDA run.'
}, t => checkImport(t, { providerRun: true }));
