import assert from 'node:assert/strict';
import { exec, execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Vector3 } from 'three';
import yauzl from 'yauzl';
import { ZipFile } from 'yazl';
import { browserBuildSpecialist, createBrowserBuildRunner } from '../src/browser-build-runner.mjs';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { readGlbDocument } from '../src/glb-model.mjs';
import { runGodotSmoke } from '../src/godot-smoke.mjs';
import { createNedoIntake } from '../src/nedo-intake.mjs';
import { stageLiveFitting } from '../src/nedo-live-build.mjs';
import { createNedoRunner, nedoSpecialist } from '../src/nedo-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';
import { unityDesktopPlan } from '../src/unity-desktop.mjs';
import { checkUnrealDesktopAssembly, unrealDesktopPlan } from '../src/unreal-desktop.mjs';
import { unrealGarmentSource } from '../src/unreal-garment-source.mjs';
import { createWebBuilds } from '../src/web-build.mjs';
import { movingBodyFitting } from '../src/environment/three/garment-fitting.mjs';

const run = promisify(execFile);
const runShell = promisify(exec);
const blender = process.env.GAMEBRAIN_TEST_BLENDER;
const realRollout = process.env.GAMEBRAIN_TEST_NEDO_ROLLOUT;
const realMetrics = process.env.GAMEBRAIN_TEST_NEDO_METRICS;
const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
const realPython = process.env.GAMEBRAIN_TEST_NEDO_PYTHON;
const realSource = process.env.GAMEBRAIN_TEST_NEDO_SOURCE;
const realWeights = process.env.GAMEBRAIN_TEST_NEDO_WEIGHTS;
const fixturePython = process.env.GAMEBRAIN_TEST_NEDO_FIXTURE_PYTHON;
const godot = process.env.GAMEBRAIN_TEST_NEDO_GODOT;
const dotnet = process.env.GAMEBRAIN_TEST_DOTNET;
const cxx = process.env.GAMEBRAIN_TEST_CXX;
const three = process.env.GAMEBRAIN_TEST_NEDO_THREE;
const realVite = process.env.GAMEBRAIN_TEST_NEDO_VITE === '1';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

test('missing recipe reader identifies the Python setup before CUDA runs', { skip: !fixturePython }, async () => {
  const script = fileURLToPath(new URL('../src/nedo-simulation.py', import.meta.url));
  await assert.rejects(run(fixturePython, ['-I', '-S', script]), error => {
    assert.match(error.stderr.trim(), /^GameBrain NeDO recipe: Install PyYAML in the configured NeDO Python environment [^\r\n]+$/u);
    return true;
  });
});

async function verifyUnrealSolver(directory, project, module = 'GameBrainFitting') {
  await mkdir(directory);
  const source = join(directory, 'fit.cpp');
  const output = join(directory, process.platform === 'win32' ? 'fit.exe' : 'fit');
  await writeFile(source, `#include "FittingModel.h"
#include <fstream>
#include <iomanip>
#include <iostream>
#include <iterator>

using namespace GameBrainFitting;
std::vector<std::uint8_t> read(const char* name) {
  std::ifstream input(name, std::ios::binary);
  return {std::istreambuf_iterator<char>(input), std::istreambuf_iterator<char>()};
}

int main(int argc, char** argv) {
  if (argc != 3) return 1;
  ImportBasis basis;
  if (!calibrateProbe({3700, 1100, 2300}, {300, 100, 200}, basis) || basis.flipWinding() ||
      (basis.decode({3700, 1100, 2300}, .01) - Vector{11, 23, -37}).squared() > 1e-14 ||
      calibrateProbe({0, 0, 0}, {300, 100, 200}, basis)) return 5;
  auto input = read(argv[1]);
  const auto body = read(argv[2]);
  Model model;
  if (!readModel(input, body, model)) return 2;
  Solver dry, storm;
  if (!dry.setup(model) || !storm.setup(std::move(model))) return 3;
  auto pin = storm.data.anchors[0].point;
  auto first = storm.points[pin];
  int contacts = 0;
  for (int i = 0; i < 36; ++i) {
    dry.advance(Solver::Step, {}, {0, -9.81, 0}, 0);
    storm.advance(Solver::Step, {17, 0, 3}, {0, -9.81, 0}, 62);
    contacts += storm.contacts;
  }
  double travel = 0;
  for (std::size_t i = 0; i < dry.points.size(); ++i) travel = std::max(travel, (dry.points[i] - storm.points[i]).length());
  auto anchor = storm.points[pin];
  double windDoesNotMovePin = (anchor - dry.points[pin]).length();
  const auto wetness = storm.wetness;
  storm.bodyMoving = false;
  storm.advance(1.0 / 30, {17, 0, 3}, {0, -9.81, 0}, 62);
  double pause = (anchor - storm.points[pin]).length();
  storm.reset();
  double heave = 0, deckClearance = 0;
  if (storm.data.mount.enabled) {
    MountMotion tracker;
    tracker.sample({}, 1.0 / 60);
    tracker.sample({}, 1.0 / 60);
    tracker.sample({0, .0067, 0}, 1.0 / 60);
    Solver riding, still;
    if (!riding.setup(storm.data) || !still.setup(storm.data)) return 6;
    const Vector gravity{0, -9.81, 0};
    riding.advance(1.0 / 60, tracker.velocity * -1, gravity - tracker.acceleration, 0);
    still.advance(1.0 / 60, {}, gravity, 0);
    const auto& mount = storm.data.mount;
    for (std::size_t i = 0; i < riding.points.size(); ++i)
      heave = std::max(heave, (still.points[i].y - riding.points[i].y) * mount.scale);
    auto unlinked = storm.data;
    unlinked.links.clear();
    Solver deck;
    if (!deck.setup(std::move(unlinked))) return 7;
    std::size_t hem = 0;
    while (std::any_of(storm.data.anchors.begin(), storm.data.anchors.end(), [&](const Anchor& a) { return a.point == hem; })) ++hem;
    deck.points[hem] = (mount.deckLow + mount.deckHigh) * .5;
    deck.points[hem].y = mount.deckHigh.y - .02 / mount.scale;
    deck.advance(Solver::Step, {}, gravity, 0);
    deckClearance = (deck.points[hem].y - mount.deckHigh.y) * mount.scale;
  }
  input.push_back(0);
  if (readModel(input, body, model)) return 4;
  std::cout << std::setprecision(15) << storm.data.anchors.size() << ' ' << anchor.x - first.x << ' ' << travel << ' '
    << contacts << ' ' << wetness << ' ' << windDoesNotMovePin << ' ' << pause << ' ' << (storm.points[pin] - first).length()
    << ' ' << heave << ' ' << deckClearance << '\\n';
}
`);
  const headers = join(project, 'Source', module);
  const flags = basename(cxx).toLowerCase() === 'cl.exe'
    ? ['/nologo', '/std:c++20', '/EHsc', '/W4', '/WX', '/I' + headers, source, '/Fe:' + output]
    : ['-std=c++20', '-Wall', '-Wextra', '-Werror', '-pedantic', '-I', headers, source, '-o', output];
  await run(cxx, flags, { cwd: directory, timeout: 60_000, windowsHide: true });
  const { stdout } = await run(output, [join(project, 'Content/GameBrainData/Fitting.bin'), join(project, 'Content/GameBrainData/BodyMotion.bin')],
    { cwd: directory, timeout: 15_000, windowsHide: true });
  return stdout.trim().split(/\s+/u).map(Number);
}

async function verifyUnitySolver(directory, project, motion, model) {
  const solver = join(directory, 'model');
  await mkdir(solver, { recursive: true });
  const file = 'FittingModel.cs';
  await copyFile(join(project, 'Assets/GameBrain/Runtime', file), join(solver, file));
  await Promise.all([
    writeFile(join(directory, 'NuGet.Config'), '<configuration><packageSources><clear/>' +
      '<add key="nuget.org" value="https://api.nuget.org/v3/index.json"/></packageSources></configuration>'),
    writeFile(join(solver, 'Model.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup>' +
      '<TargetFramework>netstandard2.1</TargetFramework><LangVersion>9</LangVersion></PropertyGroup></Project>'),
    writeFile(join(directory, 'Run.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType>' +
      '<TargetFramework>net10.0</TargetFramework><EnableDefaultCompileItems>false</EnableDefaultCompileItems>' +
      '</PropertyGroup><ItemGroup><Compile Include="Probe.cs"/><ProjectReference Include="model/Model.csproj"/></ItemGroup></Project>'),
    writeFile(join(directory, 'Probe.cs'), `using System;
using System.IO;
using System.Linq;
using System.Numerics;
using System.Text.Json;
using GameBrain.FittingKit;

var input = JsonSerializer.Deserialize<FittingData>(File.ReadAllText(args[0]), new JsonSerializerOptions { IncludeFields = true });
var motion = File.ReadAllBytes(args[1]);
var dry = new FittingModel(input, motion);
var storm = new FittingModel(input, motion);
int pin = input.anchors[0].point;
var initial = dry.Points[pin];
var gravity = new Vector3(0, -9.81f, 0);
var wind = new Vector3(17, 0, 3);
int contacts = 0;
for (int i = 0; i < 36; i++) {
    dry.Advance(FittingModel.Step, Vector3.Zero, gravity, 0);
    storm.Advance(FittingModel.Step, wind, gravity, 62);
    contacts += storm.Contacts;
}
float travel = storm.Points.Zip(dry.Points, Vector3.Distance).Max();
var anchor = storm.Points[pin];
float anchorDifference = Vector3.Distance(anchor, dry.Points[pin]);
float wetness = storm.Wetness;
storm.BodyMoving = false;
storm.Advance(1.0 / 30, wind, gravity, 62);
float pausedDifference = Vector3.Distance(anchor, storm.Points[pin]);
storm.Reset();
float heave = 0, deckClearance = 0;
if (input.IsMounted) {
    var tracker = new GarmentMountMotion();
    tracker.Sample(Vector3.Zero, 1f / 60);
    tracker.Sample(Vector3.Zero, 1f / 60);
    tracker.Sample(Vector3.UnitY * .0067f, 1f / 60);
    var riding = new FittingModel(input, motion);
    var still = new FittingModel(input, motion);
    riding.Advance(1.0 / 60, -tracker.Velocity, gravity - tracker.Acceleration, 0);
    still.Advance(1.0 / 60, Vector3.Zero, gravity, 0);
    heave = riding.Points.Zip(still.Points, (a, b) => b.Y - a.Y).Max() * input.mount.scale;

    input.links = Array.Empty<FittingData.Link>();
    var deck = new FittingModel(input, motion);
    int hem = Enumerable.Range(0, deck.Points.Length).First(point => !input.anchors.Any(anchor => anchor.point == point));
    float[] bounds = input.mount.deck;
    deck.Points[hem] = new Vector3((bounds[0] + bounds[3]) * .5f, bounds[4] - .02f / input.mount.scale,
        (bounds[2] + bounds[5]) * .5f);
    deck.Advance(FittingModel.Step, Vector3.Zero, gravity, 0);
    deckClearance = (deck.Points[hem].Y - bounds[4]) * input.mount.scale;
}
Console.WriteLine("UNITY_FITTING " + JsonSerializer.Serialize(new { pins = input.anchors.Length, travel, wetness, contacts,
    movement = anchor.X - initial.X, anchorDifference, pausedDifference, resetDifference = Vector3.Distance(initial, storm.Points[pin]),
    heave, deckClearance }));
`)
  ]);
  const { stdout } = await run(dotnet, ['run', '--project', join(directory, 'Run.csproj'), '--', model, motion], {
    cwd: directory, timeout: 50_000, windowsHide: true, env: { ...process.env, DOTNET_CLI_HOME: directory,
      NUGET_PACKAGES: join(directory, 'packages'), DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' }
  });
  return JSON.parse(/^UNITY_FITTING (.+)$/mu.exec(stdout)?.[1] ?? 'null');
}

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
rest = np.asarray([(0,1,0),(1,1,0),(0,1,1),(1,1,1)],dtype=np.float32)
cloth = np.stack([rest, rest + [0,.3,0], rest + [0,.6,0]]).astype('float32')
body = cloth[:, :3] - [0, .8, 0]
fields = dict(positions=cloth, body_positions=body, faces=np.array([[0,2,1],[1,2,3]]), body_faces=np.array([[0,2,1]]),
              component_id=np.array([0,0,0,0]), face_component_id=np.array([8,9]), saved_steps=np.array([0,10,15]),
              times=np.array([0,1/30,.05]), dt=1/30)
result = dict(status="complete", failure=None, steps=15, total_steps=15, weights="/private/owner/checkpoint")
np.savez(root/"rollout.npz", **fields, metadata_json=json.dumps(result))
np.savez(root/"partial.npz", **fields, metadata_json=json.dumps(dict(result,status="failed",steps=10)))
fields["faces"][0,0] = 99
np.savez(root/"bad-topology.npz", **fields, metadata_json=json.dumps(result))
np.savez(root/"unsupported.npz", **fields, metadata_json=json.dumps(result), object_payload=np.array([{}],dtype=object))
long_steps = np.arange(65)*10
long_time = long_steps/300
long_cloth = np.stack([rest + [0,t*.3,0] for t in long_time]).astype("float32")
long_body = np.stack([body[0]]*len(long_steps))
np.savez(root/"long.npz", **dict(fields, positions=long_cloth, body_positions=long_body, saved_steps=long_steps,
         times=long_time, faces=np.array([[0,2,1],[1,2,3]]), metadata_json=json.dumps(dict(result, steps=640, total_steps=640))))
(root/"long-metrics.jsonl").write_text(json.dumps(dict(step=640,time=float(long_time[-1]),edge_max=1,edge_p99=1))+"\\n")
bad_probe = dict(step=10,time=1/30,edge_max=1.08,edge_p99=1.02,body_max_depth_mm=0.1)
last_probe = dict(step=15,time=.05,edge_max=1.07,edge_p99=1.03,body_max_depth_mm=0.2,vt_dropped_last_query=0)
(root/"metrics.jsonl").write_text(json.dumps(bad_probe)+"\\n"+json.dumps(last_probe)+"\\n")
`;

const authorSurface = `import bpy, numpy as np, sys
from pathlib import Path
source, target, wrong = sys.argv[-3:]
with np.load(source, allow_pickle=False) as data:
    positions = data["positions"][0] if "positions" in data else data["cloth_positions"]
    faces = data["faces"] if "faces" in data else data["triangles"]
    faces = [tuple(int(v) for v in f) for f in faces]
coords = [(x,-z,y) for x,y,z in positions]
mesh = bpy.data.meshes.new("Authored cloth")
order = [f[1:] + f[:1] for f in reversed(faces)]
if wrong == "yes":
    order[0] = tuple(reversed(order[0]))
mesh.from_pydata(coords, [], order)
obj = bpy.data.objects.new("Wardrobe", mesh)
bpy.context.collection.objects.link(obj)
image = bpy.data.images.new("Woven swatch", width=2, height=2, alpha=True)
image.pixels = [0.1, 0.3, 0.8, 1, 0.7, 0.2, 0.1, 1, 0.7, 0.2, 0.1, 1, 0.1, 0.3, 0.8, 1]
image.pack()
for name in ("Lining", "Outer weave"):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    if name == "Outer weave":
        texture = mat.node_tree.nodes.new("ShaderNodeTexImage")
        texture.image = image
        mat.node_tree.links.new(texture.outputs["Color"], mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])
    else:
        dye = mat.node_tree.nodes.new("ShaderNodeVertexColor")
        dye.layer_name = "Dye"
        mat.node_tree.links.new(dye.outputs["Color"], mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])
    mesh.materials.append(mat)
mesh.uv_layers.new(name="Pattern")
mesh.color_attributes.new(name="Dye", type="FLOAT_COLOR", domain="CORNER")
mesh.color_attributes.active_color = mesh.color_attributes["Dye"]
uv = mesh.uv_layers["Pattern"]
colors = mesh.color_attributes["Dye"]
for poly, original in zip(mesh.polygons, reversed(range(len(faces)))):
    poly.material_index = original % 2
    for loop in poly.loop_indices:
        rank = sorted(faces[original]).index(mesh.loops[loop].vertex_index)
        uv.uv[loop].vector = (0.12 + (original % 2) * 0.51 + rank * 0.06, 0.19 + rank * 0.26)
        colors.data[loop].color = (0.1 + (original % 2) * 0.4, 0.2 + rank * 0.2, 0.75, 1)
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
assert "FINISHED" in bpy.ops.export_scene.gltf(filepath=str(Path(target)), export_format="GLB",
    use_selection=True, export_animations=False, export_vertex_color="ACTIVE")
`;

async function surfaceFixture(source, target, wrong = false) {
  await run(blender, ['--background', '--factory-startup', '--python-exit-code', '1',
    '--python-expr', authorSurface, '--', source, target, wrong ? 'yes' : 'no'], { timeout: 30_000 });
  return readFile(target);
}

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
    faces = {tuple(sorted(int(x) for x in f)): i for i,f in enumerate(source["faces"])}
    for actual, index in ((initial,0),(final,-1)):
        expected = [(x,-z,y) for x,y,z in source["positions"][index]]
        assert equal_vertices(actual, expected), index
${(godot || three || realVite) && imported.runtime?.status === 'ready' ? `    import json
    times = source["times"]
    positions = source["positions"]
    mid = float((times[-2]+times[-1])*0.5)
    Path(sys.argv[-2]).with_name("runtime-poses.json").write_text(json.dumps({
        "base": positions[0].tolist(), "morphTargets": len(times)-1, "authored": ${imported.surface ? 'True' : 'False'},
        "samples": [[float(times[0]), positions[0].tolist()], [float(times[-2]), positions[-2].tolist()],
                    [mid, ((positions[-2]+positions[-1])*0.5).tolist()], [float(times[-1]), positions[-1].tolist()]]
    }), encoding="utf-8")
` : ''}
${imported.surface ? `cache_materials = dict(zip(${JSON.stringify(imported.surface.materials)}, ${JSON.stringify(imported.surface.faceSets)}))
def verify_surface(mesh, cached=False):
    names = cache_materials if cached else {name: name for name in cache_materials}
    assert set(mat.name for mat in mesh.materials) == set(names.values()), [mat.name for mat in mesh.materials]
    assert len(mesh.uv_layers) == 1
    uv = mesh.uv_layers.active.uv
    assert len(mesh.color_attributes) == 1
    colors = mesh.color_attributes[0]
    for poly in mesh.polygons:
        verts = tuple(sorted(poly.vertices))
        index = faces[verts]
        assert mesh.materials[poly.material_index].name == names["Outer weave" if index % 2 else "Lining"]
        for corner in poly.loop_indices:
            rank = verts.index(mesh.loops[corner].vertex_index)
            expected = (0.12 + (index % 2) * 0.51 + rank * 0.06, 0.19 + rank * 0.26)
            assert all(math.isclose(a,b,abs_tol=1e-6) for a,b in zip(uv[corner].vector,expected)), (index, rank, tuple(uv[corner].vector))
            color = colors.data[corner if colors.domain == "CORNER" else mesh.loops[corner].vertex_index].color
            rgba = (0.1 + (index % 2) * 0.4, 0.2 + rank * 0.2, 0.75, 1)
            assert all(math.isclose(a,b,abs_tol=0.008) for a,b in zip(color,rgba)), (index, rank, tuple(color))

verify_surface(cloth.data)
mat = bpy.data.materials["Outer weave"]
image = next(node.image for node in mat.node_tree.nodes if node.type == "TEX_IMAGE")
assert image.packed_file and image.packed_file.size > 0
assert tuple(image.size) == (2, 2)
vertex_color = next(node for node in bpy.data.materials["Lining"].node_tree.nodes if node.type in {"VERTEX_COLOR", "ATTRIBUTE"})
color_name = vertex_color.attribute_name if vertex_color.type == "ATTRIBUTE" else vertex_color.layer_name
assert (color_name in cloth.data.color_attributes or
        (not color_name and cloth.data.color_attributes.active_color)), (color_name, list(cloth.data.color_attributes.keys()))
` : ''}
${fixture ? `assert [v.value for v in cloth.data.attributes['nedo_component'].data] == [0,0,0,0]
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
    ${imported.surface ? 'verify_surface(cloth.evaluated_get(bpy.context.evaluated_depsgraph_get()).data, cached=True)' : ''}
print("GameBrain Alembic vertex verification passed")`;
  const { stdout } = await run(blender, ['--background', '--disable-autoexec', join(root, 'deformation.blend'),
    '--python-exit-code', '1', '--python-expr', probe, '--', join(root, 'verified-rollout.npz'), join(root, 'deformation.abc')], { timeout: 30_000 });
  assert.match(stdout, /GameBrain Alembic vertex verification passed/u);
}

async function verifyGameAnimation(t, root, kit) {
  if (!godot) return;
  const project = join(root, 'engine');
  await mkdir(project);
  await Promise.all([
    writeFile(join(project, 'deformation.glb'), kit.get('deformation.glb')),
    writeFile(join(project, 'project.godot'), '[rendering]\nrenderer/rendering_method="gl_compatibility"\n'),
    copyFile(join(root, 'runtime-poses.json'), join(project, 'runtime-poses.json')),
    copyFile(new URL('./fixtures/nedo-runtime.gd', import.meta.url), join(project, 'runtime-probe.gd'))
  ]);
  await run(godot, ['--headless', '--editor', '--path', project, '--import'], { timeout: 60_000, windowsHide: true });
  const { stdout, stderr } = await run(godot, ['--path', project, '--rendering-method', 'gl_compatibility',
    '--audio-driver', 'Dummy', '--position', '-2000,-2000', '--resolution', '200x120', '--script', 'res://runtime-probe.gd'],
  { timeout: 25_000, windowsHide: true });
  assert.doesNotMatch(stderr, /^(?:SCRIPT ERROR|ERROR):/mu);
  const report = /^CLOTH_GLTF (.+)$/mu.exec(stdout);
  assert.ok(report, stdout);
  t.diagnostic('Godot deformation · ' + report[1]);
}

async function verifyBrowserAnimation(t, root, kit) {
  if (!three) return;
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: chrome });
  try {
    const page = await browser.newPage();
    await page.route('https://cloth.gamebrain.test/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/') return route.fulfill({
        contentType: 'text/html',
        body: await readFile(new URL('./fixtures/nedo-runtime-browser.html', import.meta.url))
      });
      if (path === '/deformation.glb') return route.fulfill({ contentType: 'model/gltf-binary', body: kit.get('deformation.glb') });
      if (path === '/runtime-poses.json') return route.fulfill({ path: join(root, 'runtime-poses.json'), contentType: 'application/json' });
      if (/^\/vendor\/(?:build|examples\/jsm)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.js$/u.test(path)) {
        return route.fulfill({ path: join(three, path.slice('/vendor/'.length)), contentType: 'text/javascript' });
      }
      return route.abort();
    });
    await page.goto('https://cloth.gamebrain.test/');
    await page.waitForFunction(() => typeof window.verifyDeformation === 'function');
    const report = await page.evaluate(() => window.verifyDeformation());
    t.diagnostic('Three.js deformation · ' + JSON.stringify(report));
  } finally { await browser.close(); }
}

async function shipBrowserFixture({ root, store, runner, project, animation, send, page }) {
  const workspace = await realpath(join(root, 'browser-workspace'));
  const fixture = new URL('../fixtures/three/weather-signal/', import.meta.url);
  const probe = (await readFile(new URL('./fixtures/nedo-runtime-browser.html', import.meta.url), 'utf8')).split('<script type="module">')[1]
    .split('</script>')[0].replace("'/deformation.glb'", "new URL('./gamebrain-assets/models/deformation.glb', document.baseURI).href")
    .replace("'/runtime-poses.json'", "'./runtime-poses.json'");
  await mkdir(join(workspace, 'public'));
  await Promise.all([
    copyFile(new URL('package.json', fixture), join(workspace, 'package.json')),
    copyFile(new URL('package-lock.json', fixture), join(workspace, 'package-lock.json')),
    copyFile(join(root, 'runtime-poses.json'), join(workspace, 'public/runtime-poses.json')),
    writeFile(join(workspace, 'index.html'), `<!doctype html><title>Wardrobe playtest</title>
      <button id="play">Play cloth</button><p role="status">Ready.</p><script type="module" src="./play.mjs"></script>`),
    writeFile(join(workspace, 'play.mjs'), probe + `
      document.querySelector('#play').onclick = async () => {
        const status = document.querySelector('[role=status]');
        try {
          const result = await window.verifyDeformation();
          status.textContent = result.surfaces === 2 ? 'Cloth playback passed.' : 'Missing material surfaces.';
        } catch (error) { status.textContent = error.message; }
      };`)
  ]);
  await runShell('npm ci --ignore-scripts --no-audit --no-fund', { cwd: workspace, timeout: 120_000, windowsHide: true });
  const base = `/studio/projects/${project}`;
  async function post(url, fields = {}) {
    const response = await send(url, new URLSearchParams(fields));
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  const mission = await post(base + '/missions/browser-assets', { 'asset-0': animation.version_id, 'path-0': 'models/deformation.glb' });
  const missionId = mission.split('/').at(-1);
  const details = () => store.missions.details(project, missionId);
  const approved = JSON.parse(details().tasks[0].input).browserAssets.assets[0];
  assert.equal(approved.sha256, animation.sha256);
  let now = Date.now();
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => now });
  assert.equal(await worker.tick(), false);
  await post(mission + '/authorize', { mode: 'mission', reviewed: details().reviewKey });
  assert.equal(await worker.tick(), true);
  await runner.stop();
  now += 180_000;
  assert.equal(await worker.tick(), true);
  assert.equal(details().tasks[0].run_state, 'completed', details().tasks[0].answer);
  const [build] = store.browserBuildJobs.list(project);
  const revisionRoute = base + '/revisions';
  await post(revisionRoute, { label: 'Animated wardrobe QA', destination: 'browser', browserBuildId: build.id, notes: 'Cloth playback.' });
  const [revision] = store.projectDetails(project).revisions;
  assert.equal(revision.browserBuild.libraryAssets[0].sha256, animation.sha256);
  const revisionPath = revisionRoute + '/' + revision.id;
  assert.equal((await send(revisionPath + '/publish', new URLSearchParams())).status, 409);
  const player = await send(revisionPath + '/play');
  const privateAssetPath = /src="(\/screen-assets\/[^"/]+\/)/u.exec(await player.text())?.[1];
  assert.ok(privateAssetPath);
  const assetPath = 'gamebrain-assets/models/deformation.glb';
  const asset = await send(privateAssetPath + assetPath);
  assert.equal(asset.status, 200);
  assert.equal(sha256(Buffer.from(await asset.arrayBuffer())), animation.sha256);
  await page.goto(new URL(revisionPath + '/play', page.url()).href);
  const frame = page.frameLocator('iframe');
  await frame.getByRole('button', { name: 'Play cloth' }).click();
  await frame.getByText('Cloth playback passed.', { exact: true }).waitFor();
  await post(revisionPath + '/review', { reviewer: 'Studio QA', decision: 'accepted', evidence: 'Played the staged cloth animation.' });
  await post(revisionPath + '/publish');
  const listing = store.projectDetails(project).listing;
  const publicPlayer = await send(`/releases/${listing.release_id}/play`, undefined, { anonymous: true });
  const publicPath = /src="(\/play-assets\/[^"/]+\/)/u.exec(await publicPlayer.text())?.[1];
  assert.ok(publicPath);
  const publicAsset = await send(publicPath + assetPath, undefined, { anonymous: true });
  assert.equal(publicAsset.status, 200);
  assert.equal(sha256(Buffer.from(await publicAsset.arrayBuffer())), animation.sha256);
  assert.equal(await readFile(join(workspace, 'public', assetPath)).catch(error => error.code), 'ENOENT');
}

async function checkImport(t, { providerRun = false } = {}) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-nedo-test-')));
  const library = join(root, 'library');
  const scratchRoot = join(root, 'scratch');
  const store = openStudio(join(root, 'studio.sqlite'));
  const libraryFiles = createLibraryFiles({ storageDirectory: library });
  const nedo = createNedoIntake({ scratchRoot, blender });
  const webBuilds = createWebBuilds({ storageDirectory: join(root, 'browser-builds') });
  const browserBuild = createBrowserBuildRunner({ jobs: store.browserBuildJobs, scratchRoot, studioState: root, webBuilds,
    libraryFiles, loadAsset: store.library.browserAsset });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, browserBuild });
  const key = 'deformation-private-verification-key';
  const server = createStudioServer({ store, accessKey: key, runner, nedo, libraryFiles, webBuilds, environmentScratchRoot: scratchRoot });
  let browser;
  let page;
  t.after(async () => {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  if (!providerRun) await run(blender, ['--background', '--factory-startup', '--python-exit-code', '1',
    '--python-expr', generate, '--', root], { timeout: 30_000 });
  const [rollout, metrics] = await Promise.all([
    readFile(providerRun ? realRollout : join(root, 'rollout.npz')), readFile(providerRun ? realMetrics : join(root, 'metrics.jsonl'))
  ]);
  const surface = providerRun ? undefined : await surfaceFixture(join(root, 'rollout.npz'), join(root, 'garment.glb'));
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
  const project = store.createProject({ title: 'Physics stage', media: 'game', creator: 'Studio', description: 'Cloth cache playback' });
  const content = `/studio/projects/${project}/content`;
  const path = content + '/deformation';
  function form(source = rollout, log = metrics, garment = surface) {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.set(key, value);
    body.set('rollout', new Blob([source]), 'rollout.npz');
    body.set('metrics', new Blob([log]), 'metrics.jsonl');
    if (garment) body.set('surface', new Blob([garment]), 'garment.glb');
    return body;
  }
  if (!providerRun) {
    assert.equal((await send(path, form(), { anonymous: true })).status, 401);
    assert.equal((await send(path, form(), { from: 'https://foreign.example' })).status, 403);
    for (const filename of ['partial.npz', 'bad-topology.npz', 'unsupported.npz']) {
      assert.equal((await send(path, form(await readFile(join(root, filename))))).status, 422, filename);
    }
    assert.equal((await send(path, form(rollout, Buffer.from(metrics.toString().split('\n')[0])))).status, 422);
    const outsideModel = await send(path, form(rollout, metrics, Buffer.from('unusable GLB')));
    assert.equal(outsideModel.status, 422);
    assert.match(await outsideModel.text(), /self-contained, static garment/u);
    const wrongSurface = await surfaceFixture(join(root, 'rollout.npz'), join(root, 'wrong.glb'), true);
    const mismatch = await send(path, form(rollout, metrics, wrongSurface));
    assert.equal(mismatch.status, 422);
    assert.match(await mismatch.text(), /oriented triangle topology/u);
    assert.deepEqual(store.library.nedoRuns(project), []);
  }
  let anchor;
  if (chrome && !providerRun) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + content);
    await page.getByRole('link', { name: 'Cloth and deformation' }).click();
    await page.getByLabel('Deformation title').fill(fields.title);
    await page.getByLabel('Source credit').fill(fields.credit);
    await page.getByLabel('Usage rights').fill(fields.rights);
    await page.getByLabel('NeDO rollout').setInputFiles({ name: 'rollout.npz', mimeType: 'application/octet-stream', buffer: rollout });
    await page.getByLabel('Solver measurements').setInputFiles({ name: 'metrics.jsonl', mimeType: 'application/x-ndjson', buffer: metrics });
    await page.getByLabel('Textured garment GLB').setInputFiles({ name: 'garment.glb', mimeType: 'model/gltf-binary', buffer: surface });
    await page.getByRole('button', { name: 'Import and pin in Library' }).click();
    await page.getByRole('link', { name: 'Download deformation kit' }).waitFor();
    await page.getByText('Animated glTF included', { exact: true }).waitFor();
    await page.waitForLoadState('load');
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
  if (surface) {
    const model = await readGlbDocument(surface, surface.length);
    const positions = model.meshes.flatMap(mesh => mesh.primitives.map(primitive => model.accessors[primitive.attributes.POSITION]));
    assert.ok(positions.reduce((total, accessor) => total + accessor.count, 0) > receipt.vertices);
    assert.equal(receipt.surface.sha256, sha256(surface));
    assert.equal(receipt.surface.archivePath, 'garment.glb');
    assert.deepEqual([...receipt.surface.materials].sort(), ['Lining', 'Outer weave']);
    assert.equal(receipt.surface.packedImages, 1);
    assert.equal(receipt.surface.colorLayers.length, 1);
  }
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
  const kitBytes = Buffer.from(await (await get(imported.kit_asset, imported.kit_version)).arrayBuffer());
  const kit = await loadZip(kitBytes);
  assert.deepEqual([...kit.keys()].sort(), ['deformation.abc', 'deformation.glb', 'deformation.json', ...(surface ? ['garment.glb'] : []), 'metrics.jsonl', 'rollout.npz']);
  assert.equal(receipt.runtime.file, 'deformation.glb');
  assert.equal(receipt.runtime.sha256, sha256(kit.get('deformation.glb')));
  assert.equal(receipt.runtime.morphTargets, receipt.sourceFrames - 1);
  if (surface) assert.deepEqual(kit.get('garment.glb'), surface);
  assert.deepEqual(kit.get('rollout.npz'), rollout);
  assert.deepEqual(kit.get('metrics.jsonl'), metrics);
  assert.deepEqual(JSON.parse(kit.get('deformation.json')), receipt);
  assert.doesNotMatch(JSON.stringify(receipt), /private\/owner/u);
  const sceneBytes = Buffer.from(await (await get(imported.asset_id, imported.id)).arrayBuffer());
  await Promise.all([writeFile(join(root, 'deformation.blend'), sceneBytes), writeFile(join(root, 'deformation.abc'), kit.get('deformation.abc')),
    writeFile(join(root, 'verified-rollout.npz'), kit.get('rollout.npz'))]);
  await verifyBake(root, receipt, !providerRun);
  if (!providerRun) {
    const previousDb = join(root, 'schema-74.sqlite');
    const sourceDb = new DatabaseSync(join(root, 'studio.sqlite'));
    try { sourceDb.prepare('VACUUM INTO ?').run(previousDb); } finally { sourceDb.close(); }
    const previousSchema = new DatabaseSync(previousDb);
    try { previousSchema.exec('DROP TABLE film_outcome_comparison; DROP TABLE film_outcome_note; DROP TABLE library_camera_sequence; DROP TABLE canvas_version_change; DROP TABLE gameplay_finding; DROP TABLE canvas_note; DROP TABLE library_nedo_runtime; PRAGMA user_version = 74;'); } finally { previousSchema.close(); }
    const migrated = openStudio(previousDb);
    try {
      const previous = migrated.library.nedoRuntimeSource(project, imported.id);
      assert.equal(previous.kit.id, imported.kit_version);
      assert.equal(previous.runtime.sha256, receipt.runtime.sha256);
      assert.equal(previous.existing, null);
    } finally { migrated.close(); }
    const pin = path + '/' + imported.id + '/runtime';
    const body = new URLSearchParams();
    assert.equal((await send(pin, body, { anonymous: true })).status, 401);
    assert.equal((await send(pin, body, { from: 'https://foreign.example' })).status, 403);
    const other = store.createProject({ title: 'Other production', media: 'game', creator: 'Studio', description: 'Pin isolation' });
    assert.equal((await send(pin.replace(project, other), body)).status, 404);
    const kitPath = join(library, imported.kit_version);
    const damaged = Buffer.from(kitBytes);
    damaged[0] ^= 0xff;
    await writeFile(kitPath, damaged);
    await utimes(kitPath, new Date(0), new Date(0));
    assert.equal((await send(pin, body)).status, 409);
    assert.deepEqual(store.library.browserAssets(project), []);
    await writeFile(kitPath, kitBytes);
    const reused = await send(pin, body);
    assert.equal(reused.status, 303, await reused.text());
    assert.equal(reused.headers.get('location'), path + '#nedo-' + imported.id);
    const [animation] = store.library.browserAssets(project);
    assert.equal(animation.filename, 'deformation.glb');
    assert.equal(animation.sha256, receipt.runtime.sha256);
    assert.equal(animation.rights, fields.rights);
    assert.deepEqual(Buffer.from(await (await get(animation.asset_id, animation.version_id)).arrayBuffer()), kit.get('deformation.glb'));
    const animationDetails = await send('/studio/library/assets/' + animation.asset_id);
    assert.match(await animationDetails.text(), new RegExp(`/studio/library/assets/${imported.kit_asset}#version-${imported.kit_version}">Source deformation kit`, 'u'));
    assert.equal((await send(pin, body)).status, 303);
    store.library.unpin(project, animation.version_id);
    assert.equal((await send(pin, body)).status, 303);
    assert.deepEqual(store.library.browserAssets(project).map(asset => asset.version_id), [animation.version_id]);
    assert.equal((await readdir(library)).length, 3);
    assert.deepEqual(await readdir(scratchRoot), []);
    const workspace = join(root, 'browser-workspace');
    await mkdir(workspace);
    store.missions.saveScope(project, { workspace: await realpath(workspace), mode: 'mission',
      agentIds: [browserBuildSpecialist.id], actions: ['build'] });
    const buildForm = `/studio/projects/${project}/missions/browser-assets?asset=${animation.version_id}`;
    assert.equal((await send(buildForm.replace(project, other))).status, 404);
    assert.match(await (await send(buildForm)).text(), new RegExp(`value="${animation.version_id}" selected`, 'u'));
    if (page) {
      await page.goto(origin + path);
      await page.getByRole('link', { name: 'Use in browser build' }).click();
      assert.equal(await page.getByLabel('Pinned asset version').inputValue(), animation.version_id);
      assert.equal(await page.getByLabel('Path inside gamebrain-assets').inputValue(), 'models/deformation.glb');
    }
    await verifyGameAnimation(t, root, kit);
    await verifyBrowserAnimation(t, root, kit);
    if (realVite) {
      assert.ok(page, 'Set native Chrome for the Vite play test.');
      await shipBrowserFixture({ root, store, runner, project, animation, send, page });
    }
    const oversized = form(await readFile(join(root, 'long.npz')), await readFile(join(root, 'long-metrics.jsonl')), null);
    oversized.set('title', 'Long cloth take');
    const response = await send(path, oversized);
    assert.equal(response.status, 303, await response.text());
    const [long] = store.library.nedoRuns(project);
    assert.equal(long.receipt.sourceFrames, 65);
    assert.deepEqual(long.receipt.runtime, { status: 'unavailable', reason: 'clip-budget' });
    const longKit = await loadZip(Buffer.from(await (await get(long.kit_asset, long.kit_version)).arrayBuffer()));
    assert.ok(longKit.has('deformation.abc'));
    assert.equal(longKit.has('deformation.glb'), false);
    assert.equal((await send(path + '/' + long.id + '/runtime', body)).status, 409);
  }
}

test('Studio pins a verified NeDO archive, editable Blender samples and a replayable Alembic cache', {
  timeout: 210_000, skip: !blender && 'Set native Blender with Alembic.'
}, checkImport);

test('imports and replays the actual NeDO CUDA rollout in Blender and Alembic', {
  timeout: 120_000, skip: (!blender || !realRollout || !realMetrics) && 'Set native Blender and matching outputs from a completed CUDA run.'
}, t => checkImport(t, { providerRun: true }));

test('Studio holds NeDO mission drafts when the local solver is unavailable', async t => {
  const store = openStudio(':memory:');
  const key = 'local-nedo-configuration-test';
  const server = createStudioServer({ store, accessKey: key });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const session = await fetch(origin + '/studio/sign-in', { method: 'POST', redirect: 'manual',
    headers: { Origin: origin }, body: new URLSearchParams({ key }) });
  const project = store.createProject({ title: 'Wardrobe test', media: 'film', creator: 'Studio', description: 'Local solver' });
  const response = await fetch(origin + `/studio/projects/${project}/content/deformation/generate`, {
    method: 'POST', redirect: 'manual', headers: { Origin: origin, Cookie: session.headers.get('set-cookie').split(';')[0] },
    body: new URLSearchParams({ recipe: 'wardrobe' })
  });
  assert.equal(response.status, 409);
  assert.match(await response.text(), /Configure the local NeDO solver/u);
});

const wardrobe = `from pathlib import Path
import sys
import numpy as np

def ring_mesh(levels, segments, offset=0, caps=False):
    points = [(r * np.cos(a), y, r * np.sin(a)) for y, r in levels
              for a in 2 * np.pi * (np.arange(segments) + offset) / segments]
    triangles = []
    for row in range(len(levels) - 1):
        for column in range(segments):
            a = row * segments + column
            b = row * segments + (column + 1) % segments
            c, d = a + segments, b + segments
            triangles.extend([(a, b, c), (b, d, c)])
    if caps:
        top, bottom = len(points), len(points) + 1
        points.extend([(0, levels[0][0], 0), (0, levels[-1][0], 0)])
        last_ring = (len(levels) - 1) * segments
        for column in range(segments):
            next_column = (column + 1) % segments
            triangles.extend([(top, next_column, column), (bottom, last_ring + column, last_ring + next_column)])
    return np.array(points, dtype=np.float32), np.array(triangles, dtype=np.int64)

sequence = Path(sys.argv[-1])
cloth, triangles = ring_mesh([(0.25 - 0.045 * i, 0.215 + 0.011 * i) for i in range(12)], 24, 0.5)
body, faces = ring_mesh([(0.29, 0.14), (0.20, 0.18), (0.14, 0.19), (0.06, 0.215), (0.0, 0.255),
                         (-0.12, 0.265), (-0.25, 0.23), (-0.36, 0.19)], 32, caps=True)
body_frames = np.stack([body + np.array([x, y, 0], dtype=np.float32) for x,y in [(0,0), (.015,.005), (-.012,.009)]])
np.savez(sequence / "garment.npz", rest=cloth, triangles=triangles, cloth_positions=cloth,
         cloth_velocities=np.zeros_like(cloth), component_id=np.zeros(len(cloth), dtype=np.int64))
np.savez(sequence / "body.npz", vertices=body_frames, body_triangles=faces, timestamps=[0, 0.15, 0.3])
`;

async function checkNedoReviewWidth(page) {
  const review = page.getByRole('heading', { name: 'Reviewed NeDO inputs' });
  await review.waitFor();
  // Navigation can expose the heading before the stylesheet wraps long hashes.
  await page.waitForLoadState('load');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  const files = review.locator('..').locator('details');
  await files.getByText('Source files', { exact: true }).click();
  await files.locator('code').first().waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
}

async function checkMission(t, live = false) {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-nedo-mission-test-'));
  const store = openStudio(join(root, 'studio.sqlite'));
  const project = store.createProject({ title: 'Wardrobe', media: 'film', creator: 'Studio', description: 'Cloth fitting' });
  const other = store.createProject({ title: 'Other wardrobe', media: 'film', creator: 'Studio', description: 'Private separation' });
  const recipesRoot = join(root, 'recipes');
  const recipe = join(recipesRoot, project, 'skirt-fitting');
  const sequence = join(recipe, 'body-motion');
  const scratchRoot = join(root, 'scratch');
  const sourceRoot = live ? realSource : join(root, 'solver');
  const weights = live ? realWeights : join(root, 'weights.pt');
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  const intake = createNedoIntake({ scratchRoot, blender });
  const python = live ? realPython : (fixturePython ?? process.execPath);
  let submissions = 0;
  const execute = async (python, args, options) => {
    submissions++;
    const [, , , source, stagedRecipe, stagedWeights, output] = args;
    assert.deepEqual(await readFile(join(source, 'infer.py')), await readFile(join(sourceRoot, 'infer.py')));
    assert.deepEqual(await readFile(join(stagedRecipe, 'plan.yaml')), await readFile(join(recipe, 'plan.yaml')));
    assert.deepEqual(await readFile(stagedWeights), await readFile(weights));
    if (live || fixturePython) return run(python, args, options);
    await mkdir(output);
    await Promise.all(['rollout.npz', 'metrics.jsonl'].map(file => copyFile(join(root, file), join(output, file))));
  };
  const nedoRunner = createNedoRunner({ jobs: store.nedoJobs, libraryFiles, intake, python,
    sourceRoot, weights, recipesRoot, scratchRoot, cache: process.env.GAMEBRAIN_TEST_NEDO_CACHE || join(root, 'kernel-cache'), execute });
  const runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, nedoRunner });
  const key = 'approved-deformation-local-test';
  const server = createStudioServer({ store, accessKey: key, runner, nedo: intake, nedoRunner, libraryFiles });
  let clock = Date.now();
  let browser;
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  t.after(async () => {
    await browser?.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 });
  });
  await mkdir(sequence, { recursive: true });
  const planPath = join(recipe, 'plan.yaml');
  const plan = `base_config: config.yaml
sequence: body-motion
steps: 90
save_stride: 10
check_stride: 30
physics:
  body_contact_radius: 0.008
  body_contact_stiffness: 10000.0
`;
  await writeFile(planPath, plan);
  if (live) {
    await copyFile(join(realSource, 'config.yaml'), join(recipe, 'config.yaml'));
    await run(realPython, ['-I', '-B', '-c', wardrobe, sequence], { timeout: 30_000 });
  } else {
    await mkdir(join(sourceRoot, 'examples'), { recursive: true });
    await Promise.all([writeFile(weights, 'Checked fixture weights'), writeFile(join(sourceRoot, 'infer.py'), '# Local test solver\n'),
      writeFile(join(sourceRoot, 'examples', '__init__.py'), ''),
      writeFile(join(recipe, 'config.yaml'), 'material: {}\n'), writeFile(join(sequence, 'garment.npz'), 'Fixture garment'),
      writeFile(join(sequence, 'body.npz'), 'Fixture collider')]);
    await run(blender, ['--background', '--factory-startup', '--python-exit-code', '1', '--python-expr', generate, '--', root],
      { timeout: 30_000 });
    if (fixturePython) {
      await copyFile(join(root, 'rollout.npz'), join(sequence, 'garment.npz'));
      const metrics = await readFile(join(root, 'metrics.jsonl'), 'utf8');
      await writeFile(join(sourceRoot, 'infer.py'), `from shutil import copyfile

def run_rollout(plan, weights, output):
    assert weights.read_text() == "Checked fixture weights"
    output.mkdir()
    copyfile(plan.parent / "body-motion" / "garment.npz", output / "rollout.npz")
    (output / "metrics.jsonl").write_bytes(${JSON.stringify(metrics)}.encode("utf-8"))
`);
    }
  }
  const garment = await surfaceFixture(live ? join(sequence, 'garment.npz') : join(root, 'rollout.npz'), join(recipe, 'garment.glb'));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const path = `/studio/projects/${project}/content/deformation`;
  let cookie = '';
  async function send(url, fields, options = {}) {
    return fetch(origin + url, { method: fields ? 'POST' : (options.method ?? 'GET'),
      body: fields && new URLSearchParams(fields), redirect: 'manual',
      headers: { Origin: origin, Cookie: options.anonymous ? '' : cookie } });
  }
  async function post(url, fields) {
    const response = await send(url, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  }
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  const fields = { title: 'Walk fitting', recipe: 'skirt-fitting', credit: 'Original GameBrain skirt',
    rights: 'Private studio verification fixture' };
  assert.equal((await send(path + '/generate', fields, { anonymous: true })).status, 401);
  assert.equal((await send(path + '/generate', fields)).status, 409);
  for (const id of [project, other]) store.missions.saveScope(id, {
    workspace: root, mode: 'mission', agentIds: [nedoSpecialist.id], actions: ['build']
  });
  const draftFields = (id = project) => ({ ...fields, scopeId: store.missions.scope(id).id, requestId: randomUUID() });
  assert.equal((await send(path.replace(project, other) + '/generate', draftFields(other))).status, 409);
  assert.equal((await send(path + '/generate', { ...draftFields(), recipe: '../../skirt-fitting' })).status, 409);
  let mission;
  let page;
  if (!live && chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const [name, value] = cookie.split('=');
    await page.context().addCookies([{ name, value, url: origin }]);
    await page.goto(origin + path);
    await page.getByLabel('Simulation title').fill(fields.title);
    await page.getByLabel('NeDO recipe').selectOption(fields.recipe);
    await page.getByLabel('Simulation source credit').fill(fields.credit);
    await page.getByLabel('Simulation usage rights').fill(fields.rights);
    await page.getByRole('button', { name: 'Draft NeDO simulation' }).click();
    await checkNedoReviewWidth(page);
    mission = new URL(page.url()).pathname;
  } else mission = await post(path + '/generate', draftFields());
  const details = url => store.missions.details(project, url.split('/').at(-1));
  assert.equal(details(mission).state, 'draft');
  assert.equal(await worker.tick(), false);
  assert.equal(submissions, 0);
  const [draft] = details(mission).tasks;
  assert.equal((await send(mission + '/tasks/' + draft.id + '/remove', {})).status, 409);
  const savedSource = JSON.parse(draft.input).nedoSimulation.source;
  assert.equal(savedSource.files.find(file => file.path === 'plan.yaml').sha256, sha256(Buffer.from(plan)));
  assert.equal(savedSource.checkpoint, sha256(await readFile(weights)));

  async function executeMission(url, change) {
    await post(url + '/authorize', { mode: 'mission', reviewed: details(url).reviewKey });
    if (change) await change();
    assert.equal(await worker.tick(), true);
    await runner.stop();
    clock += 180_000;
    assert.equal(await worker.tick(), true);
    return details(url).tasks[0];
  }
  const finished = await executeMission(mission);
  assert.equal(finished.run_state, 'completed', finished.answer);
  assert.equal(submissions, 1);
  assert.deepEqual(store.library.nedoRuns(project), []);
  const [result] = store.content.nedoSimulations(project);
  assert.ok(result);
  const generated = path + '/' + result.id;
  assert.equal((await send(generated + '/blend', undefined, { anonymous: true })).status, 401);
  assert.equal((await send(generated + '/cache', undefined, { method: 'HEAD' })).status, 200);
  assert.equal((await send(generated.replace(project, other) + '/cache')).status, 404);
  const kit = await loadZip(Buffer.from(await (await send(generated + '/cache')).arrayBuffer()));
  const receipt = JSON.parse(kit.get('deformation.json'));
  assert.equal(receipt.runtime.sha256, sha256(kit.get('deformation.glb')));
  assert.deepEqual(receipt.generation, { missionDelivery: result.id, ...savedSource });
  assert.equal(receipt.surface.sha256, sha256(garment));
  assert.equal(receipt.surface.archivePath, 'recipe/garment.glb');
  assert.deepEqual(kit.get('recipe/garment.glb'), garment);
  for (const file of savedSource.files) assert.equal(sha256(kit.get('recipe/' + file.path)), file.sha256);
  assert.equal(sha256(kit.get('rollout.npz')), receipt.rolloutSha256);
  if (page) {
    await page.goto(origin + mission);
    await page.getByRole('link', { name: 'Review generated simulation' }).click();
    await page.getByRole('button', { name: 'Pin simulation in Library' }).click();
    await page.getByRole('link', { name: 'Download deformation kit' }).waitFor();
  }
  const pin = await post(generated + '/library', {});
  assert.equal(await post(generated + '/library', {}), pin);
  const [saved] = store.library.nedoRuns(project);
  assert.equal(saved.receipt.generation.missionDelivery, result.id);
  assert.equal(saved.title, fields.title);
  assert.equal(store.library.version(saved.asset_id, saved.id).rights, fields.rights);
  assert.equal(sha256(Buffer.from(await (await send(generated + '/blend')).arrayBuffer())), result.blend.sha256);
  if (live) {
    assert.equal(receipt.vertices, 288);
    assert.equal(receipt.triangles, 528);
    await Promise.all([writeFile(join(root, 'deformation.blend'), Buffer.from(await (await send(generated + '/blend')).arrayBuffer())),
      writeFile(join(root, 'deformation.abc'), kit.get('deformation.abc')), writeFile(join(root, 'verified-rollout.npz'), kit.get('rollout.npz'))]);
    await verifyBake(root, receipt, false);
    await verifyGameAnimation(t, root, kit);
    await verifyBrowserAnimation(t, root, kit);
    t.diagnostic(`CUDA skirt fitting · ${receipt.vertices} vertices · ${receipt.sourceFrames} samples · ${JSON.stringify(receipt.measurements)}`);
  }

  const stale = await post(path + '/generate', draftFields());
  const failed = await executeMission(stale, () => writeFile(planPath, plan + '\n# changed after review\n'));
  assert.equal(failed.run_state, 'failed');
  assert.match(failed.answer, /changed after review/u);
  assert.equal(submissions, 1);
  if (!live) {
    const solverChanged = await post(path + '/generate', draftFields());
    const newModule = join(sourceRoot, 'nedo', 'updated.py');
    const refused = await executeMission(solverChanged, async () => {
      await mkdir(join(sourceRoot, 'nedo'));
      await writeFile(newModule, '# Represents a solver package update.\n');
    });
    assert.equal(refused.run_state, 'failed');
    assert.match(refused.answer, /solver changed after review/u);
    assert.equal(submissions, 1);
    const garmentChanged = await post(path + '/generate', draftFields());
    const garmentPath = join(recipe, 'garment.glb');
    const refusedGarment = await executeMission(garmentChanged, () => writeFile(garmentPath, Buffer.concat([garment, Buffer.from('changed')])));
    assert.equal(refusedGarment.run_state, 'failed');
    assert.match(refusedGarment.answer, /recipe.*changed after review/u);
    assert.equal(submissions, 1);
    await writeFile(garmentPath, garment);
  }
  if (live || fixturePython) {
    await writeFile(planPath, plan.replace('config.yaml', '../config.yaml'));
    const escaped = await post(path + '/generate', draftFields());
    const invalid = await executeMission(escaped);
    assert.equal(invalid.run_state, 'failed');
    assert.match(invalid.answer, /must exist inside the recipe/u);
    assert.equal(submissions, 2);
  }
  if (!live) {
    await writeFile(planPath, plan);
    const oldFields = draftFields();
    store.missions.saveScope(project, { workspace: root, mode: 'yolo', agentIds: [nedoSpecialist.id], actions: ['build'] });
    assert.equal((await send(path + '/generate', oldFields)).status, 409);
    const submitted = draftFields();
    const automatic = await post(path + '/generate', submitted);
    assert.equal(await post(path + '/generate', submitted), automatic);
    assert.equal((await send(path + '/generate', { ...submitted, title: 'Changed submission' })).status, 409);
    assert.equal(details(automatic).state, 'ready');
    const before = submissions;
    assert.equal(await worker.tick(), true);
    await runner.stop();
    clock += 180_000;
    assert.equal(await worker.tick(), true);
    assert.equal(details(automatic).tasks[0].run_state, 'completed');
    assert.equal(submissions, before + 1);
  }
  assert.equal(store.library.nedoRuns(project).length, 1);
  assert.deepEqual(await readdir(scratchRoot), []);
}

test('the Cloth and Deformation Specialist runs a reviewed recipe and offers private, pinnable results', {
  timeout: 90_000, skip: !blender && 'Set native Blender with Alembic.'
}, t => checkMission(t));

test('an approved GameBrain mission runs the CUDA NeDO solver on an original skirt and animated collider', {
  timeout: 240_000, skip: !(blender && realPython && realSource && realWeights) && 'Set the native CUDA NeDO installation and Blender.'
}, t => checkMission(t, true));

test('pinned garment and skinned collider are sampled and simulated in an approved mission', {
  timeout: 220_000, skip: !blender && 'Set native Blender with Alembic.'
}, async t => {
  const live = Boolean(realPython && realSource && realWeights);
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-library-garment-'));
  const scratchRoot = join(root, 'scratch');
  const sourceRoot = live ? realSource : join(root, 'solver');
  const weights = live ? realWeights : join(root, 'checkpoint.pt');
  const store = openStudio(':memory:');
  const libraryFiles = createLibraryFiles({ storageDirectory: join(root, 'library') });
  let runner, worker, server, browser;
  t.after(async () => {
    await browser?.close();
    await worker?.stop();
    await runner?.stop();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 75 });
  });
  if (!live) {
    await mkdir(sourceRoot);
    await writeFile(join(sourceRoot, 'infer.py'), '# Solver fixture');
    await writeFile(join(sourceRoot, 'config.yaml'), '{}');
    await writeFile(weights, 'Checkpoint fixture');
  }
  const native = (script, ...paths) => run(blender, ['--background', '--factory-startup', '--disable-autoexec',
    '--python-exit-code', '1', '--python-expr', script, '--', ...paths], { cwd: root, timeout: 45_000 });
  await native(wardrobe + `
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps, scene.frame_start, scene.frame_end = 30, 0, 30
with np.load(sequence/"body.npz") as raw:
    vertices = raw["vertices"][0][:, [0,2,1]] * [1,-1,1]
    mesh = bpy.data.meshes.new("Body proxy")
    mesh.from_pydata(vertices.tolist(), [], raw["body_triangles"].tolist())
body = bpy.data.objects.new("Body proxy", mesh)
scene.collection.objects.link(body)
rig = bpy.data.objects.new("Movement rig", bpy.data.armatures.new("Rig"))
scene.collection.objects.link(rig)
body.parent = rig
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bone = rig.data.edit_bones.new("Pelvis")
bone.head, bone.tail = (0,0,0), (0,0,1)
bpy.ops.object.mode_set(mode="OBJECT")
body.vertex_groups.new(name="Pelvis").add(list(range(len(mesh.vertices))), 1.0, "REPLACE")
body.modifiers.new("Body rig", "ARMATURE").object = rig
for frame, shift in ((0,0), (15,.045), (30,-.012)):
    pose = rig.pose.bones["Pelvis"]
    pose.location.x = shift
    pose.keyframe_insert(data_path="location", frame=frame)
data = rig.animation_data
for curve in data.action.layers[0].strips[0].channelbag(data.action_slot).fcurves:
    for key in curve.keyframe_points:
        key.interpolation = "LINEAR"
scene.frame_set(0)
assert "FINISHED" in bpy.ops.export_scene.gltf(filepath=str(sequence/"collider.glb"), export_format="GLB",
    export_animations=True, export_animation_mode="ACTIVE_ACTIONS", export_force_sampling=True,
    export_frame_range=True, export_anim_slide_to_zero=True)
`, root);
  await surfaceFixture(join(root, 'garment.npz'), join(root, 'garment.glb'));
  const project = store.createProject({ title: 'Wardrobe', media: 'game', creator: 'Studio', description: 'Cloth fitting.' });
  const other = store.createProject({ title: 'Separate wardrobe', media: 'film', creator: 'Studio', description: 'Other inputs.' });
  async function asset(filename, title) {
    const { snapshot } = await libraryFiles.retainGlb(join(root, filename), readGlbDocument);
    const saved = store.library.save(null, { title, label: 'Fitting source', credit: 'GameBrain', rights: 'Studio test asset' }, snapshot);
    store.library.pin(project, saved.assetId, saved.versionId);
    return saved;
  }
  const garment = await asset('garment.glb', 'Fitted skirt');
  const body = await asset('collider.glb', 'Walking proxy');
  const bytes = await readFile(join(root, 'collider.glb'));
  const model = await readGlbDocument(bytes, bytes.length);
  assert.equal(model.skins.length, 1);
  const binary = Buffer.from(bytes.subarray(20 + bytes.readUInt32LE(12)));
  for (const index of new Set(model.animations[0].samplers.map(sampler => sampler.input))) {
    const time = model.accessors[index];
    const view = model.bufferViews[time.bufferView];
    const start = 8 + (view.byteOffset ?? 0) + (time.byteOffset ?? 0);
    for (let i = 0; i < time.count; i++) {
      const at = start + i * (view.byteStride ?? 4);
      binary.writeFloatLE(binary.readFloatLE(at) + 1, at);
    }
    time.min[0] += 1;
    time.max[0] += 1;
  }
  const json = Buffer.from(JSON.stringify(model));
  const data = Buffer.alloc(Math.ceil(json.length / 4) * 4, 0x20);
  json.copy(data);
  const header = Buffer.from(bytes.subarray(0, 20));
  header.writeUInt32LE(header.length + data.length + binary.length, 8);
  header.writeUInt32LE(data.length, 12);
  await writeFile(join(root, 'delayed.glb'), Buffer.concat([header, data, binary]));
  const delayed = await asset('delayed.glb', 'Delayed proxy');
  store.library.pin(other, garment.assetId, garment.versionId);
  let attempts = 0;
  const execute = async (executable, args, options) => {
    attempts++;
    if (live) return run(executable, args, options);
    return native(`
import json, sys
import numpy as np
from pathlib import Path
root, output = map(Path, sys.argv[-2:])
c = np.load(root/"sequence"/"garment.npz")
b = np.load(root/"sequence"/"body.npz")
frames, times = b["vertices"], b["timestamps"]
positions = c["cloth_positions"][None,:,:] + (frames[:, :1] - frames[:1, :1])
steps = (len(times) - 1) * 10
output.mkdir()
np.savez(output/"rollout.npz", positions=positions, body_positions=frames, faces=c["triangles"],
    body_faces=b["body_triangles"], component_id=c["component_id"], saved_steps=np.arange(len(times))*10,
    times=times, dt=1/30, metadata_json=json.dumps({"status":"complete", "steps":steps, "total_steps":steps}))
(output/"metrics.jsonl").write_text(json.dumps({"step":steps,"time":float(times[-1]),"edge_max":1.0,"edge_p99":1.0})+"\\n")
`, args[4], args[6]);
  };
  const intake = createNedoIntake({ scratchRoot, blender });
  const nedoRunner = createNedoRunner({ jobs: store.nedoJobs, library: store.library, libraryFiles, blender, intake,
    python: live ? realPython : process.execPath, sourceRoot, weights, scratchRoot, execute,
    cache: process.env.GAMEBRAIN_TEST_NEDO_CACHE || join(root, 'kernels') });
  runner = createProductionRunner({ openBot: { async listAgents() { return []; } }, nedoRunner });
  const key = 'library-garment-local-test-key';
  const webBuilds = createWebBuilds({ sourceDirectory: root, storageDirectory: join(root, 'browser-builds') });
  server = createStudioServer({ store, accessKey: key, runner, nedo: intake, libraryFiles, nedoRunner, webBuilds,
    environmentScratchRoot: scratchRoot });
  let clock = Date.now();
  worker = createMissionWorker({ missions: store.missions, runner, clock: () => clock });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const send = (path, fields) => fetch(origin + path, { redirect: 'manual', headers: { Origin: origin, ...(cookie && { Cookie: cookie }) },
    ...(fields && { method: 'POST', body: new URLSearchParams(fields) }) });
  const post = async (path, fields) => {
    const response = await send(path, fields);
    assert.equal(response.status, 303, await response.text());
    return response.headers.get('location');
  };
  cookie = (await send('/studio/sign-in', { key })).headers.get('set-cookie').split(';')[0];
  for (const id of [project, other]) store.missions.saveScope(id, { workspace: root, mode: 'mission',
    agentIds: [nedoSpecialist.id], actions: ['build'] });
  const path = '/studio/projects/' + project + '/content/deformation';
  const payload = (id = project) => ({ title: 'Anchored skirt', garmentVersion: garment.versionId, colliderVersion: body.versionId,
    firstFrame: '3', frames: '9', anchor: '5', credit: 'GameBrain wardrobe', rights: 'Studio test asset',
    scopeId: store.missions.scope(id).id, requestId: randomUUID() });
  assert.match(await (await send(path)).text(), /Simulate from Library assets[\s\S]+Fitted skirt[\s\S]+Walking proxy/u);
  assert.equal((await send(path.replace(project, other) + '/generate-assets', payload(other))).status, 409);
  assert.equal((await send(path + '/generate-assets', { ...payload(), firstFrame: '30' })).status, 422);
  assert.equal((await send(path + '/generate-assets', { ...payload(), colliderVersion: delayed.versionId })).status, 422);
  async function finish(mission) {
    const id = mission.split('/').at(-1);
    assert.equal(await worker.tick(), false);
    const info = store.missions.details(project, id);
    await post(mission + '/authorize', { mode: 'mission', reviewed: info.reviewKey });
    assert.equal(await worker.tick(), true);
    await runner.stop();
    clock += 4_000;
    assert.equal(await worker.tick(), true);
    return store.missions.details(project, id).tasks[0];
  }
  const revoked = await post(path + '/generate-assets', payload());
  store.library.unpin(project, body.versionId);
  assert.equal((await finish(revoked)).run_state, 'failed');
  assert.equal(attempts, 0);
  store.library.pin(project, body.assetId, body.versionId);
  let mission;
  if (chrome) {
    const { chromium } = await import('playwright-core');
    browser = await chromium.launch({ executablePath: chrome, chromiumSandbox: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    await page.goto(origin + path);
    const options = payload();
    for (const [name, value] of Object.entries(options)) {
      if (['scopeId', 'requestId'].includes(name)) continue;
      const field = page.locator('[action$="/generate-assets"] [name="' + name + '"]');
      if (name.endsWith('Version')) await field.selectOption(value);
      else await field.fill(value);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.getByRole('button', { name: 'Draft garment simulation' }).click();
    await checkNedoReviewWidth(page);
    mission = new URL(page.url()).pathname;
  } else mission = await post(path + '/generate-assets', payload());
  assert.match(await (await send(mission)).text(), /Fitted skirt[\s\S]+Walking proxy[\s\S]+Start frame 3/u);
  const completed = await finish(mission);
  assert.equal(completed.run_state, 'completed', completed.answer);
  assert.equal(attempts, 1);
  const [result] = store.content.nedoSimulations(project);
  assert.equal(result.receipt.sourceFrames, 10);
  assert.equal(result.receipt.generation.assets.collider.sha256, sha256(bytes));
  assert.equal(result.receipt.generation.preparation.attachments, 24);
  assert.equal(result.receipt.runtime.status, 'ready');
  const cache = await send(path + '/' + result.id + '/cache');
  assert.equal(cache.status, 200);
  const kit = await loadZip(Buffer.from(await cache.arrayBuffer()));
  for (const file of result.receipt.generation.preparedFiles) assert.equal(sha256(kit.get('recipe/' + file.path)), file.sha256);
  for (const name of ['garment', 'body']) await writeFile(join(root, 'verified-' + name + '.npz'), kit.get('recipe/sequence/' + name + '.npz'));
  await writeFile(join(root, 'verified-rollout.npz'), kit.get('rollout.npz'));
  await native(`
import json
import numpy as np
from pathlib import Path
import sys
root = Path(sys.argv[-2])
source = np.load(root/"body.npz")["vertices"][0]
body = np.load(root/"verified-body.npz")["vertices"]
garment = np.load(root/"verified-garment.npz")
assert np.isclose(body[0,:,0].mean() - source[:,0].mean(), .009, atol=1e-5), body[0,:,0].mean()
assert np.allclose(body[-1]-body[0], [.027,0,0], atol=1e-5)
assert np.allclose(garment["barycentric"].sum(axis=1), 1)
assert len(garment["local_offset"]) == 24
with np.load(root/"verified-rollout.npz") as rollout:
    cloth = rollout["positions"]
    times = rollout["times"]
    (root/"runtime-poses.json").write_text(json.dumps({"base":cloth[0].tolist(), "morphTargets":len(times)-1, "authored":True,
        "samples":[[float(times[0]), cloth[0].tolist()], [float((times[-2]+times[-1])/2), ((cloth[-2]+cloth[-1])/2).tolist()],
                   [float(times[-1]), cloth[-1].tolist()]]}), encoding="utf-8")
if sys.argv[-1] == "live":
    movement = cloth[-1] - cloth[0]
    assert np.max(np.ptp(movement, axis=0)) > .003, "Expected nonrigid cloth movement"
`, root, live ? 'live' : 'fixture');
  await verifyGameAnimation(t, root, kit);
  await verifyBrowserAnimation(t, root, kit);
  await post(path + '/' + result.id + '/library', {});
  const [pinned] = store.library.nedoRuns(project);
  await post(path + '/' + pinned.id + '/runtime', {});
  assert.ok(store.library.nedoRuns(project)[0].runtime_pinned);
  const fitPage = path + '/' + pinned.id + '/live';
  const godotFit = path + '/' + pinned.id + '/godot';
  const unityFit = path + '/' + pinned.id + '/unity';
  const unrealFit = path + '/' + pinned.id + '/unreal';
  assert.match(await (await send(path)).text(), /Build live fitting/u);
  assert.match(await (await send(path)).text(), /Download Godot fitting project/u);
  assert.match(await (await send(path)).text(), /Download Unity fitting project/u);
  assert.match(await (await send(path)).text(), /Download Unreal 5\.9 Preview fitting project/u);
  const anonymous = await fetch(origin + godotFit, { redirect: 'manual' });
  assert.equal(anonymous.status, 303);
  assert.match(anonymous.headers.get('location'), /^\/studio\/sign-in/u);
  assert.equal((await send(godotFit.replace(project, other))).status, 404);
  const nativeDownload = await send(godotFit);
  assert.equal(nativeDownload.status, 200);
  const nativeFiles = await loadZip(Buffer.from(await nativeDownload.arrayBuffer()));
  assert.equal(JSON.parse(nativeFiles.get('fitting-build.json')).version, '4.8');
  const olderGodot = await loadZip(Buffer.from(await (await send(godotFit + '?version=4.7.2')).arrayBuffer()));
  assert.equal(JSON.parse(olderGodot.get('fitting-build.json')).version, '4.7.2');
  assert.deepEqual(olderGodot.get('garment.glb'), nativeFiles.get('garment.glb'));
  assert.equal((await send(godotFit + '?version=5.9.0')).status, 400);
  assert.deepEqual(nativeFiles.get('garment.glb'), kit.get('recipe/garment.glb'));
  assert.equal(JSON.parse(nativeFiles.get('fitting-build.json')).kitSha256, store.library.nedoLiveSource(project, pinned.id).kit.sha256);
  assert.equal((await fetch(origin + unityFit, { redirect: 'manual' })).status, 303);
  assert.equal((await send(unityFit.replace(project, other))).status, 404);
  const unityDownload = await send(unityFit);
  assert.equal(unityDownload.status, 200);
  const unityFiles = await loadZip(Buffer.from(await unityDownload.arrayBuffer()));
  const unityData = 'Assets/GameBrain/FittingData/';
  const unityProof = JSON.parse(unityFiles.get(unityData + 'fitting-build.json'));
  assert.equal(unityProof.version, '6000.7.1f1');
  assert.equal(unityFiles.get('ProjectSettings/ProjectVersion.txt').toString(), 'm_EditorVersion: 6000.7.1f1\n');
  const initialUnity = await loadZip(Buffer.from(await (await send(unityFit + '?version=6000.7.0f1')).arrayBuffer()));
  assert.equal(JSON.parse(initialUnity.get(unityData + 'fitting-build.json')).version, '6000.7.0f1');
  const olderUnity = await loadZip(Buffer.from(await (await send(unityFit + '?version=6000.6.12f1')).arrayBuffer()));
  assert.equal(JSON.parse(olderUnity.get(unityData + 'fitting-build.json')).version, '6000.6.12f1');
  assert.equal(olderUnity.get('ProjectSettings/ProjectVersion.txt').toString(), 'm_EditorVersion: 6000.6.12f1\n');
  assert.equal((await send(unityFit + '?version=7000.0.0b1')).status, 400);
  assert.deepEqual(unityFiles.get(unityData + 'garment.glb'), kit.get('recipe/garment.glb'));
  assert.equal(unityProof.kitSha256, store.library.nedoLiveSource(project, pinned.id).kit.sha256);
  assert.equal(unityProof.convertedSha256, sha256(unityFiles.get(unityData + 'fitting.json')));
  const unityProject = join(root, 'unity-live-fitting');
  for (const [filename, file] of unityFiles) {
    const target = join(unityProject, filename);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, file);
  }
  for (const platform of ['windows', 'linux']) {
    const plan = await unityDesktopPlan(unityProject, platform);
    assert.equal(plan.version, unityProof.version);
    assert.ok(plan.commands.build[0].args.includes('GameBrain.FittingKit.Editor.FittingProject.BuildDesktop'));
    assert.ok(plan.commands.build[0].args.includes(platform === 'windows' ? '{output}/Game.exe' : '{output}/Game.x86_64'));
  }
  const conflictingRecipe = join(unityProject, 'ProjectSettings/GameBrainEnvironmentBuild.json');
  await writeFile(conflictingRecipe, JSON.stringify({ schema: 1, recipe: 'gamebrain-environment' }));
  await assert.rejects(unityDesktopPlan(unityProject, 'windows'), /one GameBrain desktop build recipe/u);
  await rm(conflictingRecipe);
  assert.equal((await fetch(origin + unrealFit, { redirect: 'manual' })).status, 303);
  assert.equal((await send(unrealFit.replace(project, other))).status, 404);
  assert.equal((await send(unrealFit + '?version=5.7.0')).status, 400);
  let unrealProject, unrealFiles;
  const archived = await loadZip(Buffer.from(await (await send(unrealFit + '?version=5.9.0')).arrayBuffer()));
  assert.equal(JSON.parse(archived.get('fitting-build.json')).preview, true);
  for (const [version, url] of [['5.8.4', unrealFit + '?version=5.8.4'], ['5.9.0', unrealFit]]) {
    const response = await send(url);
    assert.equal(response.status, 200, `Unreal ${version} download`);
    unrealFiles = await loadZip(Buffer.from(await response.arrayBuffer()));
    assert.deepEqual(unrealFiles.get('Build/GameBrain/Input/Garment.glb'), kit.get('recipe/garment.glb'));
    assert.equal(JSON.parse(unrealFiles.get('gamebrain-unreal.json')).editorVersion, version);
    const receipt = JSON.parse(unrealFiles.get('fitting-build.json'));
    assert.equal(receipt.channel, 'stable');
    assert.equal(receipt.preview, false);
    assert.equal(JSON.parse(unrealFiles.get('gamebrain-unreal.json')).editorChannel, receipt.channel);
    assert.equal(receipt.kitSha256, store.library.nedoLiveSource(project, pinned.id).kit.sha256);
    assert.equal(receipt.modelSha256, sha256(unrealFiles.get('Content/GameBrainData/Fitting.bin')));
    // Use a descriptor and build-version fixture to check dispatch independently of an installed Unreal SDK.
    unrealProject = join(root, 'unreal-fitting-' + version);
    for (const [filename, file] of unrealFiles) {
      const target = join(unrealProject, filename);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, file);
    }
    const fixtureEngine = join(root, 'unreal-engine-' + version);
    const editor = join(fixtureEngine, 'Binaries', 'Host', 'UnrealEditor');
    await mkdir(dirname(editor), { recursive: true });
    await mkdir(join(fixtureEngine, 'Build'));
    const [MajorVersion, MinorVersion, PatchVersion] = version.split('.').map(Number);
    await writeFile(editor, 'Editor command planning fixture');
    await writeFile(join(fixtureEngine, 'Build/Build.version'), JSON.stringify({ MajorVersion, MinorVersion, PatchVersion }));
    for (const platform of ['windows', 'linux']) {
      const plan = await unrealDesktopPlan(unrealProject, platform, editor);
      assert.ok(plan.unrealDesktop.garmentFitting);
      assert.deepEqual(plan.commands.build.map(command => command.tool), ['unreal-compile', 'unreal-editor', 'unreal']);
      assert.deepEqual(plan.commands.build[0].args.slice(0, 2), ['GameBrainFittingEditor', platform === 'windows' ? 'Win64' : 'Linux']);
      assert.match(plan.commands.build[1].args.at(-1), /AssemblePinnedGameBrainFitting/u);
      assert.ok(plan.commands.build[2].args.includes(platform === 'windows' ? '-platform=Win64' : '-platform=Linux'));
      await assert.rejects(checkUnrealDesktopAssembly(unrealProject, plan.unrealDesktop), /pinned garment fitting map/u);
    }
    const proof = join(unrealProject, 'Saved/GameBrain/FittingAssembly.json');
    const map = join(unrealProject, 'Content/GameBrain/LiveGarment.umap');
    await mkdir(dirname(proof), { recursive: true });
    await mkdir(dirname(map), { recursive: true });
    await writeFile(proof, JSON.stringify({ schema: 1, map: '/Game/GameBrain/LiveGarment' }));
    await assert.rejects(checkUnrealDesktopAssembly(unrealProject, { garmentFitting: true }), /did not produce/u);
    await writeFile(map, 'Saved map fixture for worker admission');
    await checkUnrealDesktopAssembly(unrealProject, { garmentFitting: true });
  }
  await t.test('live fitting rejects even optional compression when the browser lacks a decoder', async () => {
    const source = store.library.nedoLiveSource(project, pinned.id);
    const original = kit.get('recipe/garment.glb');
    const optionalCompression = { ...await readGlbDocument(original, original.length), extensionsUsed: ['KHR_draco_mesh_compression'] };
    const json = Buffer.from(JSON.stringify(optionalCompression));
    const data = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
    const bin = original.subarray(20 + original.readUInt32LE(12));
    const header = Buffer.from(original.subarray(0, 20));
    header.writeUInt32LE(header.length + data.length + bin.length, 8);
    header.writeUInt32LE(data.length, 12);
    const incompatible = Buffer.concat([header, data, bin]);
    const repacked = new ZipFile();
    for (const { path: filename } of source.files) {
      const name = 'recipe/' + filename;
      repacked.addBuffer(filename === 'garment.glb' ? incompatible : kit.get(name), name);
    }
    repacked.end();
    const archiveParts = [];
    for await (const chunk of repacked.outputStream) archiveParts.push(chunk);
    const archive = Buffer.concat(archiveParts);
    const testKit = { id: randomUUID(), sha256: sha256(archive), size: archive.length };
    await writeFile(join(root, 'library', testKit.id), archive);
    const inputFiles = source.files.map(file => file.path === 'garment.glb'
      ? { ...file, sha256: sha256(incompatible), size: incompatible.length } : file);
    await assert.rejects(stageLiveFitting({ source: { ...source, files: inputFiles, kit: testKit }, libraryFiles, webBuilds, scratchRoot },
      () => assert.fail('the browser build would require an unstaged decoder')), /standard geometry/u);
  });
  const firstFitting = { label: 'Live fitting review' };
  assert.equal((await send(fitPage.replace(project, other), firstFitting)).status, 404);
  const screening = await post(fitPage, firstFitting);
  const revisionPath = screening.slice(0, -'/play'.length);
  const revision = revisionPath.split('/').at(-1);
  const { build } = store.revisionWebBuild(project, revision);
  assert.equal(build.provenance.kitVersion, pinned.kit_version);
  assert.equal(build.provenance.source, 'live-garment');
  assert.equal((await send(revisionPath + '/publish', {})).status, 409);
  const packed = await send(screening + '/export');
  assert.equal(packed.status, 200, 'export contains the exact reviewed fitting');
  const browserFiles = await loadZip(Buffer.from(await packed.arrayBuffer()));
  assert.deepEqual(browserFiles.get('garment.glb'), kit.get('recipe/garment.glb'));
  const fittingModel = JSON.parse(browserFiles.get('fitting.json'));
  assert.equal(fittingModel.anchors.length, 24);
  assert.equal(fittingModel.body.frames, 10);
  assert.equal(fittingModel.positions.length, 288);
  assert.deepEqual(nativeFiles.get('body-motion.bin'), browserFiles.get('body-motion.bin'));
  assert.deepEqual(unityFiles.get(unityData + 'body-motion.bytes'), browserFiles.get('body-motion.bin'));
  assert.deepEqual(unrealFiles.get('Content/GameBrainData/BodyMotion.bin'), browserFiles.get('body-motion.bin'));
  const unrealSource = JSON.parse(unrealFiles.get('Build/GameBrain/Input/GarmentSurface.json'));
  const originalGltf = await readGlbDocument(kit.get('recipe/garment.glb'), kit.get('recipe/garment.glb').length);
  assert.deepEqual(unrealSource.materials, originalGltf.materials);
  assert.deepEqual(unrealSource.images, originalGltf.images);
  assert.ok(unrealSource.meshes[0].primitives.every(part => part.attributes.TEXCOORD_0 !== undefined && part.attributes.COLOR_0 !== undefined));
  assert.equal(unrealSource.meshes.length, 1);
  const moved = unrealGarmentSource({ ...originalGltf, scene: 0, scenes: [{ nodes: [originalGltf.nodes.length] }],
    nodes: [...originalGltf.nodes, { rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], translation: [.25, -.2, .1],
      children: originalGltf.scenes[originalGltf.scene ?? 0].nodes }] }, kit.get('recipe/garment.glb'),
  fittingModel.positions.map(([x, y, z]) => [z + .25, y - .2, .1 - x]));
  const baseVertices = unrealFiles.get('Build/GameBrain/Input/GarmentSurface.bin');
  assert.ok(Math.abs(moved.appended.readFloatLE(0) - (baseVertices.readFloatLE(8) + .25)) < 1e-6);
  assert.ok(Math.abs(moved.appended.readFloatLE(4) - (baseVertices.readFloatLE(4) - .2)) < 1e-6);
  assert.ok(Math.abs(moved.appended.readFloatLE(8) - (.1 - baseVertices.readFloatLE(0))) < 1e-6);
  if (fixturePython) {
    const rendered = join(root, 'unreal-render.glb');
    const input = join(unrealProject, 'Build/GameBrain/Input');
    await run(fixturePython, ['-B', '-c', `import pathlib, runpy, sys
script, src, destination = map(pathlib.Path, sys.argv[1:])
runpy.run_path(str(script))["prepare_render_source"](src / "Garment.glb", src / "GarmentSurface.json", src / "GarmentSurface.bin", destination)
`, join(unrealProject, 'Content/Python/PrepareGameBrainFitting.py'), input, rendered], { cwd: root, timeout: 15_000 });
    const generated = await readFile(rendered);
    assert.deepEqual(await readGlbDocument(generated, generated.length), unrealSource);
  }
  const { tree, ...sharedModel } = JSON.parse(nativeFiles.get('fitting.json'));
  assert.deepEqual(sharedModel, fittingModel);
  assert.deepEqual(tree.flatMap(node => node.faces ?? []).sort((a, b) => a - b), fittingModel.body.triangles.map((_, i) => i));
  const unityModel = JSON.parse(unityFiles.get(unityData + 'fitting.json'));
  assert.deepEqual(unityModel.positions, fittingModel.positions.flat());
  assert.deepEqual(unityModel.body.triangles, fittingModel.body.triangles.flat());
  assert.deepEqual(unityModel.tree, tree);
  const rawMotion = browserFiles.get('body-motion.bin');
  const motion = new Float32Array(rawMotion.buffer.slice(rawMotion.byteOffset, rawMotion.byteOffset + rawMotion.byteLength));
  const dry = movingBodyFitting(fittingModel, motion), storm = movingBodyFitting(fittingModel, motion);
  const anchor = fittingModel.anchors[0].point;
  const before = dry.simulation.points[anchor].clone();
  const gravity = new Vector3(0, -9.81, 0), calm = new Vector3(), wind = new Vector3(17, 0, 3);
  let contacts = 0;
  for (let i = 0; i < 36; i++) {
    dry.simulation.advance(1 / 120, calm, gravity, 0);
    storm.simulation.advance(1 / 120, wind, gravity, 62);
    contacts += storm.simulation.contacts;
  }
  assert.ok(Math.abs(dry.simulation.points[anchor].x - before.x - .027) < 1e-5);
  assert.ok(dry.simulation.points[anchor].distanceTo(storm.simulation.points[anchor]) < 1e-7);
  const windTravel = Math.max(...storm.simulation.points.map((point, i) => point.distanceTo(dry.simulation.points[i])));
  assert.ok(windTravel > .018, `expected a visible live wind response, got ${windTravel} m`);
  assert.ok(storm.simulation.wetness > .15);
  assert.ok(contacts > 0, 'live cloth contacts the moving body mesh');
  storm.setMoving(false);
  const lastPose = storm.simulation.points[anchor].clone();
  storm.simulation.advance(1 / 30, wind, gravity, 62);
  assert.ok(storm.simulation.points[anchor].distanceTo(lastPose) < 1e-7);
  storm.simulation.reset();
  assert.ok(storm.simulation.points[anchor].distanceTo(before) < 1e-7);
  if (cxx) {
    const [pins, movement, travel, contacts, wetness, offset, paused, reset] = await verifyUnrealSolver(join(root, 'unreal-solver'), unrealProject);
    assert.equal(pins, 24);
    assert.ok(Math.abs(movement - .027) < 1e-5);
    assert.ok(Math.abs(travel - windTravel) < .008, JSON.stringify({ travel, windTravel }));
    assert.ok(contacts > 0 && wetness > .15 && offset < 1e-7 && paused < 1e-7 && reset < 1e-7);
    t.diagnostic(`Unreal C++ fitting · ${pins} moving attachments · ${(travel * 100).toFixed(1)} cm wind response`);
  }
  if (dotnet) {
    const runtime = await verifyUnitySolver(join(root, 'unity-solver'), unityProject, join(unityProject, unityData, 'body-motion.bytes'),
      join(unityProject, unityData, 'fitting.json'));
    assert.ok(runtime);
    assert.equal(runtime.pins, 24);
    assert.ok(Math.abs(runtime.movement - .027) < 1e-5);
    assert.ok(Math.abs(runtime.travel - windTravel) < .008, JSON.stringify({ runtime, windTravel }));
    assert.ok(runtime.contacts > 0 && runtime.wetness > .15);
    assert.ok(runtime.anchorDifference < 1e-7 && runtime.pausedDifference < 1e-7 && runtime.resetDifference < 1e-7);
    t.diagnostic(`Unity C# fitting · ${runtime.pins} moving attachments · ${(runtime.travel * 100).toFixed(1)} cm wind response`);
  }
  if (godot) {
    const project = join(root, 'native-live-fitting');
    await mkdir(project);
    await Promise.all([...nativeFiles].map(([filename, file]) => writeFile(join(project, filename), file)));
    const runGodot = async args => {
      const output = await run(godot, ['--headless', '--path', project, ...args], { cwd: project, timeout: 40_000 });
      assert.doesNotMatch(output.stderr, /(?:SCRIPT ERROR|Parse Error|ERROR:)/u);
      return output.stdout;
    };
    const { output } = await runGodotSmoke({ directory: project, entry: 'smoke.gd', executable: godot });
    const native = JSON.parse(/^GameBrain fitting result: (.+)$/mu.exec(output)?.[1] ?? 'null');
    assert.ok(native, output);
    assert.equal(native.pins, 24);
    assert.ok(Math.abs(native.anchor[0] - .027) < 1e-5);
    assert.equal(native.surfaces, 2);
    assert.equal(native.textured, 1);
    assert.equal(native.colored, 2);
    assert.ok(native.contacts > 0);
    assert.ok(Math.abs(native.travel - windTravel) < .008, JSON.stringify({ native, windTravel }));
    const isolated = join(root, 'packed-fitting');
    await mkdir(isolated);
    const pack = join(isolated, 'fitting.pck');
    await runGodot(['--editor', '--import']);
    await runGodot(['--export-pack', process.platform === 'win32' ? 'Windows Desktop' : 'Linux Desktop', pack]);
    const packaged = await run(godot, ['--headless', '--main-pack', pack, '--quit-after', '5'], { cwd: isolated, timeout: 20_000, windowsHide: true });
    assert.doesNotMatch(packaged.stderr, /(?:SCRIPT ERROR|ERROR:)/u);
    assert.match(packaged.stdout, /GameBrain live garment ready/u);
    t.diagnostic(`Godot live fitting · ${native.pins} moving attachments · ${(native.travel * 100).toFixed(1)} cm wind response`);
  }
  if (browser) {
    const owner = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await owner.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
    const errors = [];
    owner.on('pageerror', error => errors.push(error.message));
    await owner.goto(origin + path);
    assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth), 390);
    const form = owner.locator('form[action$="/live"]');
    await form.getByLabel('Revision label').fill('Second fitting review');
    await form.getByRole('button', { name: 'Build live fitting' }).click();
    await owner.waitForURL(/\/revisions\/[0-9a-f-]+\/play$/u);
    assert.notEqual(new URL(owner.url()).pathname, screening);
    const fitting = owner.frameLocator('iframe');
    await fitting.getByRole('status').filter({ hasText: '24 attachments' }).waitFor();
    const canvas = fitting.locator('canvas');
    assert.ok((await canvas.screenshot()).length > 8192, 'renders the garment instead of a flat background');
    await fitting.getByRole('button', { name: 'Body motion' }).click();
    await fitting.getByRole('button', { name: 'Show proxy' }).click();
    await fitting.locator('#wind').fill('17');
    await fitting.locator('#rain').fill('62');
    await fitting.getByText('17 m/s').waitFor();
    await fitting.getByText('62 mm/h').waitFor();
    assert.deepEqual(errors, []);
    await owner.close();
  } else assert.notEqual(screening, await post(fitPage, { label: 'Second fitting review' }));
  await post(revisionPath + '/review', { decision: 'accepted', reviewer: 'QA', evidence: 'Verified textured cloth, live wind and moving attachments.' });
  await post(revisionPath + '/publish', {});
  const [release] = store.catalog();
  assert.deepEqual(Buffer.from(await (await send(`/play-assets/${release.id}/garment.glb`)).arrayBuffer()), browserFiles.get('garment.glb'));
  if (browser) {
    const viewer = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await viewer.goto(origin + `/releases/${release.id}/play`);
    const fitting = viewer.frameLocator('iframe');
    await fitting.getByRole('status').filter({ hasText: '24 attachments' }).waitFor();
    await Promise.all([
      viewer.waitForResponse(result => new URL(result.url()).pathname === `/releases/${release.id}/experience` && result.status() === 204
        && new URLSearchParams(result.request().postData()).get('phase') === 'start'),
      fitting.getByRole('button', { name: 'Body motion' }).click()
    ]);
    await viewer.close();
  }
  const environmentPath = `/studio/projects/${project}/content/environment`;
  const environmentInput = { title: 'Fitted buoy in the rain', timeline: JSON.stringify(environmentDefaults), garmentVersion: pinned.id };
  let environmentVersion;
  await t.test('mounts the exact pinned garment on the buoy in private browser and native environment builds', async () => {
    assert.equal((await send(environmentPath.replace(project, other), environmentInput)).status, 404);
    assert.equal((await send(environmentPath, { ...environmentInput, timeline: JSON.stringify({ ...environmentDefaults,
      cloth: { material: 'canvas', width: .85, length: .86 } }) })).status, 400);
    let owner;
    try {
      let savedPath;
      if (browser) {
        owner = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await owner.context().addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], url: origin }]);
        await owner.goto(origin + environmentPath);
        await owner.getByLabel('Environment title').fill(environmentInput.title);
        await owner.getByLabel('Wear a rain cape').check();
        await owner.getByLabel('Fitted buoy operator').selectOption(pinned.id);
        assert.equal(await owner.getByLabel('Wear a rain cape').isChecked(), false);
        await owner.getByRole('button', { name: 'Save environment and build kit' }).click();
        await owner.waitForURL(/\?timeline=[0-9a-f-]+$/u);
        savedPath = new URL(owner.url()).pathname + new URL(owner.url()).search;
        assert.equal(await owner.getByLabel('Fitted buoy operator').inputValue(), pinned.id);
      } else savedPath = await post(environmentPath, environmentInput);
      environmentVersion = new URL(savedPath, origin).searchParams.get('timeline');
      const saved = store.library.environment(project, environmentVersion);
      assert.equal(saved.profile.garment.sceneVersion, pinned.id);
      assert.equal(saved.profile.garment.kitSha256, build.provenance.kitSha256);
      assert.equal(saved.profile.cloth, undefined);
      const download = await send(`/studio/library/assets/${saved.kit_asset}/versions/${saved.kit_version}/download`);
      assert.equal(download.status, 200);
      const environmentFiles = await loadZip(Buffer.from(await download.arrayBuffer()));
      assert.deepEqual(environmentFiles.get('garment.glb'), browserFiles.get('garment.glb'));
      assert.deepEqual(environmentFiles.get('body-motion.bin'), browserFiles.get('body-motion.bin'));
      const mounted = JSON.parse(environmentFiles.get('fitting.json'));
      assert.equal(mounted.anchors.length, 24);
      const bodyFeet = Math.min(...Array.from({ length: motion.length / 3 }, (_, i) => motion[i * 3 + 1]));
      assert.ok(Math.abs(mounted.mount.origin[1] + bodyFeet * mounted.mount.scale - .355) < 1e-7);
      if (owner) await owner.getByRole('link', { name: 'Download Unity project' }).waitFor();
      const unityDownload = await send(`${environmentPath}/${environmentVersion}/unity`);
      assert.equal(unityDownload.status, 200);
      const unityFiles = await loadZip(Buffer.from(await unityDownload.arrayBuffer()));
      const unityDataPath = 'Assets/GameBrain/EnvironmentData/';
      for (const name of ['garment.glb', 'fitting.json', 'fitting-build.json']) {
        assert.deepEqual(unityFiles.get(unityDataPath + name), environmentFiles.get(name));
      }
      assert.deepEqual(unityFiles.get(unityDataPath + 'body-motion.bytes'), environmentFiles.get('body-motion.bin'));
      const converted = unityFiles.get(unityDataPath + 'fitting-unity.json');
      const unityReceipt = JSON.parse(unityFiles.get('environment-unity.json'));
      assert.equal(unityReceipt.fittingSha256, sha256(converted));
      assert.deepEqual(JSON.parse(converted).mount.deck, mounted.mount.deck.flat());
      assert.equal(JSON.parse(unityFiles.get(unityDataPath + 'scene.json')).fittedOperator, true);
      assert.equal(JSON.parse(unityFiles.get('ProjectSettings/GameBrainEnvironmentBuild.json')).recipe, 'gamebrain-environment');
      if (dotnet) {
        const unitySolver = join(root, 'mounted-unity');
        const modelPath = join(unitySolver, unityDataPath + 'fitting-unity.json');
        const motionPath = join(unitySolver, unityDataPath + 'body-motion.bytes');
        for (const [filename, bytes] of unityFiles) {
          const path = join(unitySolver, filename);
          await mkdir(dirname(path), { recursive: true });
          await writeFile(path, bytes);
        }
        const result = await verifyUnitySolver(join(root, 'mounted-unity-probe'), unitySolver, motionPath, modelPath);
        assert.equal(result.pins, 24);
        assert.ok(result.heave > .0001 && Math.abs(result.deckClearance - .004) < 1e-5, JSON.stringify(result));
        t.diagnostic(`Mounted Unity C# fitting · ${(result.deckClearance * 1000).toFixed(1)} mm deck clearance`);
      }
      if (owner) await owner.getByRole('link', { name: 'Download Unreal 5.9.0 project' }).waitFor();
      for (const [version, query] of [['5.8.4', '?version=5.8.4'], ['5.9.0', '?version=5.9.0&channel=stable']]) {
        const unrealDownload = await send(`${environmentPath}/${environmentVersion}/unreal${query}`);
        assert.equal(unrealDownload.status, 200);
        const files = await loadZip(Buffer.from(await unrealDownload.arrayBuffer()));
        const data = 'Content/GameBrainData/';
        const input = 'Build/GameBrain/Input/';
        const model = files.get(data + 'Fitting.bin');
        assert.equal(model.readUInt32LE(0), 0x32464247);
        assert.equal(JSON.parse(files.get('gamebrain-unreal.json')).editorVersion, version);
        assert.deepEqual(files.get(input + 'Garment.glb'), environmentFiles.get('garment.glb'));
        assert.deepEqual(files.get(input + 'FittingReceipt.json'), environmentFiles.get('fitting-build.json'));
        assert.deepEqual(files.get(data + 'BodyMotion.bin'), environmentFiles.get('body-motion.bin'));
        assert.deepEqual(files.get(data + 'fitting.json'), environmentFiles.get('fitting.json'));
        assert.equal(JSON.parse(files.get(data + 'scene.json')).fittedOperator, true);
        const fittingSha256 = sha256(model);
        const motionSha256 = sha256(environmentFiles.get('body-motion.bin'));
        const unrealReceipt = JSON.parse(files.get('environment-unreal.json'));
        assert.equal(unrealReceipt.fittingSha256, fittingSha256);
        assert.equal(unrealReceipt.motionSha256, motionSha256);
        const unrealEnvironment = join(root, 'mounted-unreal-' + version);
        for (const [filename, bytes] of files) {
          const path = join(unrealEnvironment, filename);
          await mkdir(dirname(path), { recursive: true });
          await writeFile(path, bytes);
        }
        const editor = join(root, 'unreal-engine-' + version, 'Binaries/Host/UnrealEditor');
        const plan = await unrealDesktopPlan(unrealEnvironment, 'linux', editor);
        assert.ok(plan.unrealDesktop.environmentKit);
        assert.match(plan.commands.build[1].args.at(-1), /AssemblePinnedGameBrainEnvironment/u);
        const map = join(unrealEnvironment, 'Content/GameBrain/PinnedEnvironment.umap');
        const proof = join(unrealEnvironment, 'Saved/GameBrain/EnvironmentAssembly.json');
        await mkdir(dirname(map), { recursive: true });
        await mkdir(dirname(proof), { recursive: true });
        const receipt = { schema: 1, map: '/Game/GameBrain/PinnedEnvironment' };
        await writeFile(map, 'Environment map fixture');
        await writeFile(proof, JSON.stringify(receipt));
        await assert.rejects(checkUnrealDesktopAssembly(unrealEnvironment, plan.unrealDesktop), /pinned environment map/u);
        if (fixturePython && version === '5.9.0') {
          const script = join(unrealEnvironment, 'Content/Python/AssemblePinnedGameBrainEnvironment.py');
          const { stdout } = await run(fixturePython, ['-B', '-c', `import runpy, sys
from types import SimpleNamespace as Stub
path, script = sys.argv[1:]
stage = Stub(get_class=lambda: 1, has_fitted_operator=lambda: False)
actors = Stub(get_all_level_actors=lambda: [stage])
unreal = Stub(Paths=Stub(project_dir=lambda: path, convert_relative_path_to_full=str),
    EditorLoadingAndSavingUtils=Stub(load_map=lambda path: True), EditorActorSubsystem=0, EditorAssetSubsystem=0,
    get_editor_subsystem=lambda kind: actors, AssetToolsHelpers=Stub(get_asset_tools=lambda: None),
    MaterialEditingLibrary=None, load_class=lambda outer, path: 1, log=print)
assemble = runpy.run_path(script)['assemble']
try:
    assemble(unreal)
except RuntimeError as error:
    assert 'missing its prepared fitted buoy operator' in str(error), error
else:
    raise AssertionError('An incomplete fitted environment was admitted.')
stage.has_fitted_operator = lambda: True
assemble(unreal)
`, unrealEnvironment, script], { cwd: root, timeout: 15_000 });
          assert.match(stdout, /environment map ready/u);
        } else await writeFile(proof, JSON.stringify({ ...receipt, fittingSha256, motionSha256 }));
        await checkUnrealDesktopAssembly(unrealEnvironment, plan.unrealDesktop);
        const modelPath = join(unrealEnvironment, data + 'Fitting.bin');
        await writeFile(modelPath, Buffer.from('Modified fitting model'));
        await assert.rejects(checkUnrealDesktopAssembly(unrealEnvironment, plan.unrealDesktop), /retain the pinned fitting/u);
        await writeFile(modelPath, model);
        const motionPath = join(unrealEnvironment, data + 'BodyMotion.bin');
        const changed = Buffer.from(environmentFiles.get('body-motion.bin'));
        changed.writeFloatLE(changed.readFloatLE(0) + .001, 0);
        await writeFile(motionPath, changed);
        await assert.rejects(checkUnrealDesktopAssembly(unrealEnvironment, plan.unrealDesktop), /retain the pinned body motion/u);
        await writeFile(motionPath, environmentFiles.get('body-motion.bin'));
        if (cxx && version === '5.9.0') {
          const [pins, , travel, , wetness, , , , heave, clearance] = await verifyUnrealSolver(
            join(root, 'mounted-unreal-probe'), unrealEnvironment, 'GameBrainEnvironment');
          assert.equal(pins, 24);
          assert.ok(travel > .01 && wetness > 0 && heave > .0001 && Math.abs(clearance - .004) < 1e-5, `${travel} ${wetness} ${heave} ${clearance}`);
          t.diagnostic(`Mounted Unreal C++ fitting · ${(clearance * 1000).toFixed(1)} mm deck clearance`);
        }
      }
      const playable = await post(`${environmentPath}/${environmentVersion}/browser`, { label: 'Mounted cloth review' });
      const revision = playable.slice(0, -'/play'.length);
      if (owner) {
        const errors = [];
        owner.on('pageerror', error => errors.push(error.message));
        await owner.goto(origin + playable);
        const view = owner.frameLocator('iframe');
        await view.getByRole('button', { name: 'Inspect garment' }).click();
        await view.getByRole('button', { name: 'Return to wide view' }).waitFor();
        await view.getByLabel('Weather time').fill('15');
        await view.getByLabel('Weather conditions').filter({ hasText: 'Rain 42 mm/h' }).waitFor();
        await view.getByLabel('Garment conditions').filter({ hasText: 'Garment wetness 68%' }).waitFor();
        const before = await view.getByLabel('Player position').textContent();
        const direction = view.getByRole('button', { name: 'Move forward' });
        await direction.focus();
        await owner.keyboard.down('ArrowUp');
        await view.getByLabel('Player position').filter({ hasNotText: before }).waitFor();
        await owner.keyboard.up('ArrowUp');
        assert.deepEqual(errors, []);
      }
      await post(revision + '/review', { decision: 'accepted', reviewer: 'QA', evidence: 'Pinned fitting mounted on a playable buoy in wind and rain.' });
      await post(revision + '/publish', {});
      const [published] = store.catalog();
      assert.deepEqual(Buffer.from(await (await send(`/play-assets/${published.id}/garment.glb`)).arrayBuffer()), environmentFiles.get('garment.glb'));
      if (godot) {
        const native = join(root, 'mounted-environment');
        const isolated = join(root, 'mounted-environment-pack');
        await Promise.all([mkdir(native), mkdir(isolated)]);
        await Promise.all([...environmentFiles].map(([filename, file]) => writeFile(join(native, filename), file)));
        function inspect(output) {
          const result = JSON.parse(/^ENVIRONMENT_CHECK (.+)$/mu.exec(output)?.[1] ?? 'null');
          assert.ok(result, output);
          assert.equal(result.fitting.anchors, 24);
          assert.ok(result.fitting.wetness > 0);
          assert.ok(result.fitting.heaveDeflection > .0001);
          assert.ok(Math.abs(result.fitting.scale - mounted.mount.scale) < 1e-6);
        }
        const { output } = await runGodotSmoke({ directory: native, entry: 'smoke.gd', executable: godot });
        inspect(output);
        const smoke = join(isolated, 'probe.gd');
        await writeFile(smoke, environmentFiles.get('smoke.gd'));
        const pack = join(isolated, 'mounted.pck');
        const runNative = async (args, cwd = native) => {
          const result = await run(godot, ['--headless', ...args], { cwd, timeout: 40_000, windowsHide: true });
          assert.doesNotMatch(result.stderr, /(?:SCRIPT ERROR|ERROR:)/u);
          return result.stdout;
        };
        await runNative(['--path', native, '--editor', '--import']);
        await runNative(['--path', native, '--export-pack', process.platform === 'win32' ? 'Windows Desktop' : 'Linux Desktop', pack]);
        inspect(await runNative(['--main-pack', pack, '--script', smoke], isolated));
      }
    } finally { await owner?.close(); }
  });
  store.library.unpin(project, pinned.kit_version);
  assert.equal((await send(fitPage, { label: 'Fitting with missing source' })).status, 409);
  assert.equal((await send(godotFit)).status, 409);
  assert.equal((await send(unityFit)).status, 409);
  assert.equal((await send(unrealFit)).status, 409);
  assert.equal((await send(`/play-assets/${release.id}/body-motion.bin`)).status, 200);
  assert.equal((await send(environmentPath, { ...environmentInput, title: 'Build after removing the source' })).status, 409);
  assert.ok(environmentVersion);
  assert.equal((await send(`${environmentPath}/${environmentVersion}/unity`)).status, 200);
  assert.equal((await send(`${environmentPath}/${environmentVersion}/unreal?version=5.9.0`)).status, 200);
  assert.match(await post(`${environmentPath}/${environmentVersion}/browser`, { label: 'Build from the saved fitting snapshot' }), /\/play$/u);
  assert.deepEqual(await readdir(scratchRoot), []);
  t.diagnostic(`${live ? 'CUDA NeDO' : 'NeDO fixture'} · 10 poses · 24 moving attachments · ${(windTravel * 100).toFixed(1)} cm live wind response`);
});
