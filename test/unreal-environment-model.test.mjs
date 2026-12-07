import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { environmentDefaults } from '../src/environment-kit.mjs';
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
    [[-31.5, 14.5], [18.32, -.83], [3, 0]].map(position => [time, ...position]));
  const frames = profile.keyframes.map(frame => `{ ${['at', 'windEast', 'windNorth', 'gust', 'rain', 'visibility', 'waveHeight',
    'currentEast', 'currentNorth'].map(field => frame[field]).join(', ')} }`).join(',\n');
  const source = join(root, 'probe.cpp');
  const bin = join(root, process.platform === 'win32' ? 'probe.exe' : 'probe');
  await writeFile(source, `#include "EnvironmentModel.h"
#include <iostream>
#include <iomanip>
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
    Coast coast{ 2, 42, { ${packed.map(v => `static_cast<float>(${v})`).join(', ')} } };
    if (!coast.valid()) return 1;
    const auto bands = waves(profile.seed, -322.75, 537.4);
    const double cases[][3] = { ${cases.map(values => `{ ${values.join(', ')} }`).join(', ')} };
    std::cout << std::setprecision(17);
    for (const auto& values : cases)
    {
        const auto local = sample(profile, values[0]);
        const auto gust = wind(profile, local, values[1], values[2]);
        const auto bed = nearshore(coast, values[1], values[2]);
        const double coastal = water(profile, bands, local, values[1], values[2], &bed);
        const double deep = water(profile, bands, local, values[1], values[2]);
        std::cout << local.drift.east << ' ' << local.drift.north << ' ' << local.windDrift.east << ' '
            << local.windDrift.north << ' ' << local.rain << ' ' << local.visibility << ' ' << gust.east << ' '
            << gust.north << ' ' << coastal << ' ' << deep << '\\n';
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
  assert.equal(values.length, cases.length + 16);
  cases.forEach(([time, east, north], i) => {
    const state = sampleEnvironment(profile, time);
    const wind = sampleWind(profile, state, east, north);
    compare(values[i], [state.driftEast, state.driftNorth, state.windDriftEast, state.windDriftNorth, state.rain,
      state.visibility, wind.east, wind.north, sampleWater(profile, waves, state, east, north, coast),
      sampleWater(profile, waves, state, east, north)]);
  });
  values.slice(cases.length).forEach((row, i) => {
    const strike = stormStrike(profile, i);
    compare(row, strike ? [strike.time, strike.east, strike.north, strike.up, strike.tilt, strike.strength,
      stormFlash(strike, strike.time + .16)] : Array(7).fill(0));
  });
  t.diagnostic(`${cases.length} local wind and water samples and 16 strike slots matched JavaScript.`);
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
