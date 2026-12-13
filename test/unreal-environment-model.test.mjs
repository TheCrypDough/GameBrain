import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { flightProbe } from '../fixtures/flight-probe.mjs';
import { buildRegionalWater } from '../src/regional-water.mjs';
import { loadRegionalWater, sampleRegionalDepth } from '../src/environment-sampler.mjs';
import { environmentWaves, loadCoastalWaves, sampleEnvironment, sampleWater, sampleWind,
  stormDefaults, stormFlash, stormStrike } from '../src/environment-sampler.mjs';

const compile = process.env.GAMEBRAIN_TEST_CXX;
const python = process.env.GAMEBRAIN_TEST_PYTHON;
const run = promisify(execFile);

test('the portable Unreal C++ runtime matches the Studio weather field', { skip: !compile && 'Set a C++20 compiler path.' }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-unreal-model-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const profile = { ...environmentDefaults, seed: 2147483647, waterLevel: .16, storm: stormDefaults };
  const bytes = Buffer.alloc(128);
  const phases = Array.from({ length: 16 }, (_, i) => (i % 4 ? i / 16 : i / 5 - .4));
  const gains = Array.from({ length: 16 }, (_, i) => i % 4 === 3 ? 0 : (i + 16) / 28);
  const packed = [...phases, ...gains];
  packed.forEach((v, i) => bytes.writeFloatLE(v, i * 4));
  const coast = loadCoastalWaves(bytes, { schema: 1, samples: 2, span: 42 });
  const waves = environmentWaves(profile.seed, -322.75, 537.4);
  const cases = [-1, 0, 7.5, 15, 24.75, 50, 74.2].flatMap(time =>
    [[-31.5, 14.5], [18.32, -.83], [3, 0], [21, 0], [-80, 0], [72, 0], [-120, -40], [0, 41], [44, 0]].map(position => [time, ...position]));
  const field = buildRegionalWater({ westMeters: -120, eastMeters: 80, southMeters: -40, northMeters: 40, metersPerSample: 2 },
    { east: 0, north: 0 }, 0, (x, y) => x === 48 ? 1 : -Math.max(.12, 1 - x / 50 + y / 200));
  const region = loadRegionalWater(field.bytes, field.record);
  await writeFile(join(root, 'regional-water.bin'), field.bytes);
  const frames = profile.keyframes.map(frame => `{ ${['at', 'windEast', 'windNorth', 'gust', 'rain', 'visibility', 'waveHeight',
    'currentEast', 'currentNorth'].map(field => frame[field]).join(', ')} }`).join(',\n');
  const source = join(root, 'probe.cpp');
  const bin = join(root, process.platform === 'win32' ? 'probe.exe' : 'probe');
  const { inputs, course, expected } = flightProbe(profile);
  const { west, east, south, north } = course.bounds;
  await writeFile(join(root, 'controls.txt'), inputs.map(row => row.join(' ')).join('\n'));
  await writeFile(source, `#include "FlightRules.h"
#include "Traffic.h"
#include <iostream>
#include <iomanip>
#include <fstream>
using namespace GameBrainWeather;
int main()
{
    Profile profile;
    profile.seed = ${profile.seed};
    profile.waterLevel = ${profile.waterLevel};
    profile.stormBase = ${stormDefaults.base};
    profile.stormDepth = ${stormDefaults.depth};
    profile.thunder = true;
    profile.frames = { ${frames} };
    GameBrainTraffic::Route road{{0,1,2,3, 2,3,4,5, 6,1,2,3}};
    Profile squall;
    for (int i = 0; i < 3; ++i) {
        Frame key{};
        key.at = i * 10;
        key.rain = i == 1 ? 92 : 0;
        squall.frames.push_back(key);
    }
    if (std::abs(GameBrainTraffic::clock(squall, 20) - 14.3) > 1e-8) return 20;
    if (road.sample(7) != std::array<double, 3>{2,3,4} || road.sample(-2) != road.sample(1)
        || std::abs(GameBrainTraffic::clock(profile, 15) - 15 * (1 - .19 * 42 / 46)) > 1e-8) return 19;
    Coast coast{ 2, 42, { ${packed.map(v => `static_cast<float>(${v})`).join(', ')} } };
    if (!coast.valid()) return 1;
    Region region{ 101, 41, -120, -40, 80, 40, {} };
    region.depths.resize(region.columns * region.rows);
    std::ifstream raw("regional-water.bin", std::ios::binary);
    if (!raw.read(reinterpret_cast<char*>(region.depths.data()), 101 * 41 * 4) || !region.valid()) return 2;
    if (!region.canEnter(-80, 0, -1, 0) || region.canEnter(72, 0, -1, 0) ||
        region.canEnter(0, 0, -std::numeric_limits<double>::infinity(), 0) || region.canEnter(0, 0, 3, 0)) return 3;
    const auto start = region.uv(-120, -40), end = region.uv(80, 40);
    if (start.east != .5 / 101 || start.north != .5 / 41 || end.east != 100.5 / 101 || end.north != 40.5 / 41) return 4;
    for (double focus : {-150., -30., 20., 80.}) {
        double last = -121;
        for (int i = -96; i <= 96; ++i) {
            const double x = Region::axis(i / 96., focus, -120, 80);
            if (x < last || x < -120.0001 || x > 80.0001 || (i == 0 && x != std::clamp(focus, -120., 80.))) return 5;
            last = x;
        }
        if (std::abs(last - 80) > 1e-8) return 6;
    }
    if (wake({-3, 1.53}, {4, 0}) < .4 || wake({3, 1.53}, {4, 0}) != 0 || wake({-3, 1.53}, {}) != 0) return 7;
    const auto bands = waves(profile.seed, -322.75, 537.4);
    const double cases[][3] = { ${cases.map(values => `{ ${values.join(', ')} }`).join(', ')} };
    std::cout << std::setprecision(17);
    GameBrainFlight::Course course{${course.seconds}, ${course.speed}, ${course.radius},
        {${west}, ${south}}, {${east}, ${north}}, {${course.gates.map(pair => `{${pair.join(', ')}}`).join(', ')}}};
    GameBrainFlight::Run trial;
    std::ifstream controls("controls.txt");
    double x, y, dt;
    int reset;
    while (controls >> x >> y >> dt >> reset)
    {
        if (reset) trial = {};
        const auto drift = wind(profile, sample(profile, trial.elapsed), trial.point.east, trial.point.north);
        trial.advance(course, {x, y}, drift, dt);
        std::cout << trial.point.east << ' ' << trial.point.north << ' ' << trial.velocity.east << ' ' << trial.velocity.north
            << ' ' << trial.elapsed << ' ' << trial.reached << ' ' << static_cast<int>(trial.status) << '\\n';
    }
    for (const auto& values : cases)
    {
        const auto local = sample(profile, values[0]);
        const auto gust = wind(profile, local, values[1], values[2]);
        const auto bed = nearshore(coast, values[1], values[2]);
        const double coastal = water(profile, bands, local, values[1], values[2], &bed);
        const double deep = water(profile, bands, local, values[1], values[2]);
        const double depth = region.depth(values[1], values[2]);
        std::cout << local.drift.east << ' ' << local.drift.north << ' ' << local.windDrift.east << ' '
            << local.windDrift.north << ' ' << local.rain << ' ' << local.visibility << ' ' << gust.east << ' '
            << gust.north << ' ' << coastal << ' ' << deep << ' ' << depth << ' '
            << regionalWater(profile, bands, local, values[1], values[2], coast, depth) << ' '
            << regionalWater(profile, bands, local, values[1], values[2], {}, depth) << '\\n';
    }
    for (int slot = 0; slot < 16; ++slot)
    {
        const auto event = strike(profile, slot);
        std::cout << event.at << ' ' << event.east << ' ' << event.north << ' ' << event.up << ' ' << event.tilt
            << ' ' << event.strength << ' ' << flash(event, event.at + .16) << '\\n';
    }
}
`);
  const includes = fileURLToPath(new URL('../src/environment/unreal/Source/GameBrainEnvironment/', import.meta.url));
  const flags = basename(compile).toLowerCase() === 'cl.exe'
    ? ['/nologo', '/std:c++20', '/EHsc', '/W4', '/WX', '/I' + includes.replace(/[\\/]$/u, ''), source, '/Fe:' + bin]
    : ['-std=c++20', '-Wall', '-Wextra', '-Werror', '-pedantic', '-I', includes, source, '-o', bin];
  await run(compile, flags, { cwd: root });
  const { stdout } = await run(bin, [], { cwd: root });
  const values = stdout.trim().split(/\r?\n/u).map(row => row.split(' ').map(Number));
  function compare(actual, expected) {
    assert.equal(actual.length, expected.length);
    actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-7, `${value} differs from ${expected[index]}`));
  }
  assert.equal(values.length, inputs.length + cases.length + 16);
  values.splice(0, inputs.length).forEach((row, i) => compare(row, expected[i]));
  t.diagnostic(`${inputs.length} C++ flight steps matched the browser through the finish and timeout.`);
  cases.forEach(([time, east, north], i) => {
    const state = sampleEnvironment(profile, time);
    const wind = sampleWind(profile, state, east, north);
    compare(values[i], [state.driftEast, state.driftNorth, state.windDriftEast, state.windDriftNorth, state.rain,
      state.visibility, wind.east, wind.north, sampleWater(profile, waves, state, east, north, coast),
      sampleWater(profile, waves, state, east, north), sampleRegionalDepth(region, east, north),
      sampleWater(profile, waves, state, east, north, coast, region), sampleWater(profile, waves, state, east, north, null, region)]);
  });
  values.slice(cases.length).forEach((row, i) => {
    const strike = stormStrike(profile, i);
    compare(row, strike ? [strike.time, strike.east, strike.north, strike.up, strike.tilt, strike.strength,
      stormFlash(strike, strike.time + .16)] : Array(7).fill(0));
  });
  t.diagnostic(`${cases.length} local wind and water samples and 16 strike slots matched JavaScript.`);
});

test('Unreal shoreline import preserves south-first grid orientation, dry cells and the field checksum', {
  skip: !python && 'Set a Python executable path.'
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-shore-mask-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('../src/environment/unreal/AssembleEnvironment.py', import.meta.url));
  await run(python, ['-B', '-c', `
import hashlib, pathlib, runpy, struct, sys
module = runpy.run_path(sys.argv[1])
data = pathlib.Path(sys.argv[2])
path = data / "regional-water.bin"
mask = data / "depth.tga"
values = [-8.0, -0.001, 0, .001, 20, -1, 1, -20, 0, .01, -1, 2]
raw = struct.pack("<12f", *values)
path.write_bytes(raw)
layout = dict(regionalColumns=4, regionalRows=3, regionalSha256=hashlib.sha256(raw).hexdigest())
assert module["regional_bytes"](data, {}) is None
module["write_regional_mask"](mask, layout, module["regional_bytes"](data, layout))
encoded = mask.read_bytes()
assert len(encoded) == 18 + len(values) * 3
assert struct.unpack_from("<HHBB", encoded, 12) == (4, 3, 24, 32)
decoded = []
for index, depth in enumerate(values):
    b, g, r = struct.unpack_from("BBB", encoded, 18 + 3 * index)
    value = sum(channel * weight / 255 for channel, weight in zip((r, g, b), module["DEPTH_WEIGHTS"])) - .5
    assert (value > 0) == (depth > 0)
    decoded.append(value)
for i in (4, 5, 6, 9, 10):
    expected = values[i] / (values[i] - values[i + 1])
    actual = decoded[i] / (decoded[i] - decoded[i + 1])
    assert abs(actual - expected) < .00001, (expected, actual)
for damaged in [raw[:-4], b"ABCD" + raw[4:]]:
    path.write_bytes(damaged)
    try:
        module["regional_bytes"](data, layout)
        raise AssertionError("Damaged water field accepted")
    except ValueError:
        pass
`, script, root]);
});

test('Unreal terrain calibration detects recentering and keeps the shared launch frame', {
  skip: !python && 'Set a Python executable path.'
}, async () => {
  const script = fileURLToPath(new URL('../src/environment/unreal/AssembleEnvironment.py', import.meta.url));
  await run(python, ['-B', '-c', `
import itertools, math, runpy, sys
script = runpy.run_path(sys.argv[1])
basis, normal = script["basis_from_probe"], script["actor_basis"]
projection, verify = script["projected_bounds"], script["require_bounds"]
source = ((10, 21, -40), (12, 25, -34))
origin = (37, 11, 23)
for order in ((0, 2, 1), (2, 0, 1)):
    for signs in itertools.product((-1, 1), repeat=3):
        axes = tuple(zip(order, signs))
        bounds = projection(source, axes, (0, 0, 0))
        sorted_bounds = tuple(zip(*(sorted(axis) for axis in zip(*bounds))))
        assert basis(*sorted_bounds) == axes
        yaw, scale = normal(axes)
        r = math.radians(yaw)
        c, s = math.cos(r), math.sin(r)
        def transform(point):
            x, y, z = (value * factor for value, factor in zip(point, scale))
            return (x * c - y * s - origin[0] * 100, x * s + y * c - origin[1] * 100, z - origin[2] * 100)
        placed = tuple(zip(*(sorted(axis) for axis in zip(*(transform(point) for point in bounds)))))
        verify(placed, projection(source, script["TARGET"], origin), "projected limits")
try:
    basis((-100, -200, -300), (100, 200, 300))
    raise AssertionError("Recentered data was accepted")
except ValueError:
    pass
try:
    verify(((0, 0, 0), (10, 20, 30)), ((0, 0, 0), (10, 20, 31.6)), "changed bounds")
    raise AssertionError("Changed bounds were accepted")
except ValueError:
    pass
`, script]);
});
