import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { advanceLaunch, guideRescue, launchHull, rescueRun } from '../src/environment/three/launch-physics.mjs';

const run = promisify(execFile);
const compiler = process.env.GAMEBRAIN_TEST_CXX;
const powershell = process.env.GAMEBRAIN_TEST_PWSH || (process.platform === 'win32' && 'pwsh.exe');

async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-rescue-check-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));
  return root;
}

// Test the exported source directly. Observe the full pose, drift, active
// crew and speed after turns in both directions, a brake and a reverse.
function compare(output) {
  const h = launchHull(0, 0, 0);
  const crew = rescueRun(0, 0);
  const weather = { currentEast: 1.5, currentNorth: -.65, windEast: -7, windNorth: 4 };
  const water = (x, z) => Math.sin(x / 4) * .27 + Math.cos(z / 3) * .18;
  h.y = water(0, 0) + .17;
  const expected = [];
  for (let i = 0; i < 360; i++) {
    const dt = Math.min(.05, i === 98 ? .18 : i % 2 ? 1 / 45 : 1 / 72);
    const drive = i < 190 ? 1 : -1, steer = i < 61 ? -1 : i < 154 ? 1 : 0;
    const magnitude = Math.max(1, Math.hypot(drive, steer));
    advanceLaunch(h, dt, drive / magnitude, steer / magnitude, weather, water);
    guideRescue(crew, h, weather, dt);
    if (i % 60 === 59) expected.push(h.x, h.y, h.z, h.pitch, h.roll, h.heading, h.speed, h.elapsed, crew.rafts[0].x, crew.rafts[0].z);
  }
  const actual = output.trim().split(/\s+/u).map(Number);
  assert.equal(actual.length, expected.length);
  expected.forEach((v, i) => assert.ok(Math.abs(v - actual[i]) < 1e-8, `sample ${i}: ${actual[i]} vs ${v}`));
}

test('Unity rescue C# matches browser motion, blocks a waterfront and transfers moored crews in order', {
  skip: !powershell && 'Set GAMEBRAIN_TEST_PWSH to PowerShell 7.'
}, async t => {
  const root = await workspace(t);
  const source = fileURLToPath(new URL('../src/environment/unity/', import.meta.url));
  await writeFile(join(root, 'Probe.cs'), `using System;
using System.Security.Cryptography;
using GameBrain.EnvironmentKit;
using static System.Math;
public static class Probe
{
    public static void Check()
    {
        var chart = new RescueChart { rafts = new[] { new RaftPoint { z = -44 }, new RaftPoint { x = 20, z = -44 } },
            pickupRadius = 6, pickupSpeed = 3, alongsideSeconds = .45 };
        var w = new WeatherState { CurrentEast = 1.5, CurrentNorth = -.65, WindEast = -7, WindNorth = 4 };
        var h = new RescueRun(chart, 0, (x,z) => Sin(x / 4) * .27 + Cos(z / 3) * .18);
        h.Pilot(.1, 0, 0, w);
        if (h.Underway || h.Elapsed != 0 || h.Target.x != 0) throw new Exception("idle clock");
        for (int i = 0; i < 360; i++) {
            h.Pilot(i == 98 ? .18 : i % 2 == 1 ? 1.0 / 45 : 1.0 / 72, i < 190 ? 1 : -1, i < 61 ? -1 : i < 154 ? 1 : 0, w);
            if (i % 60 == 59) foreach (var v in new[] { h.X, h.Y, h.Z, h.Pitch, h.Roll, h.Heading, h.Speed, h.Elapsed, h.Target.x, h.Target.z })
                Console.WriteLine(v.ToString("R", System.Globalization.CultureInfo.InvariantCulture));
        }
        var bytes = new byte[16];
        Buffer.BlockCopy(new float[] { 5, 5, 5, 5 }, 0, bytes, 0, 16);
        var region = new RegionalField(bytes, new SceneData { regionalColumns = 2, regionalRows = 2,
            west = -60, right = 60, south = -60, top = 60,
            regionalSha256 = BitConverter.ToString(SHA256.Create().ComputeHash(bytes)).Replace("-", "") });
        chart.moored = chart.buildings = true;
        var mask = new byte[(361 * 361 + 7) / 8];
        int cell = (180 - 8) * 361 + 180;
        mask[cell >> 3] = (byte)(1 << (cell & 7));
        h = new RescueRun(chart, 0, (x,z) => 0, region, mask);
        for (int i = 0; i < 180; i++) h.Advance(1.0 / 60, 1, 0, default);
        if (!h.Grounded || h.Z <= -6 || h.Z > -5.7 || h.Speed != 0) throw new Exception("waterfront");
        for (int i = 0; i < 60; i++) h.Advance(1.0 / 60, -1, 0, default);
        if (h.Grounded || h.Z < -5) throw new Exception("reverse");
        h = new RescueRun(chart, 0, (x,z) => 0, region, mask) { Z = -44, Vx = 4 };
        w = new WeatherState { CurrentEast = 4 };
        h.Advance(.1, 0, 0, w);
        if (h.Alongside != 0 || h.Speed < 3 || h.Target.x != 0) throw new Exception("ground speed");
        h.Vx = 0;
        for (int i = 0; i < 5; i++) h.Advance(.1, 0, 0, default);
        if (h.Aboard != 1 || h.Target.x != 20) throw new Exception("first crew");
        h.X = 20;
        for (int i = 0; i < 5; i++) h.Advance(.1, 0, 0, default);
        if (!h.Finished || h.Aboard != 2) throw new Exception("finish");
    }
}`);
  const files = [join(source, 'EnvironmentModel.cs'), join(source, 'RescueRules.cs'), join(root, 'Probe.cs')];
  const { stdout } = await run(powershell, ['-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference = 'Stop'; Add-Type -Path ($env:GB_PROBE_FILES | ConvertFrom-Json); [Probe]::Check()"],
  { cwd: root, env: { ...process.env, GB_PROBE_FILES: JSON.stringify(files) }, windowsHide: true });
  compare(stdout);
});

test('Unreal rescue C++ matches browser motion, blocks a waterfront and transfers moored crews in order', {
  skip: !compiler && 'Set GAMEBRAIN_TEST_CXX to a C++20 compiler.'
}, async t => {
  const root = await workspace(t);
  const source = fileURLToPath(new URL('../src/environment/unreal/Source/GameBrainEnvironment/', import.meta.url));
  await writeFile(join(root, 'probe.cpp'), `#include "RescueRules.h"
#include <cassert>
#include <iostream>
#include <iomanip>
int main() {
    GameBrainRescue::Run h;
    h.chart = { {{0,-44}, {20,-44}}, 6, 3, .45, false };
    h.Reset(0);
    GameBrainWeather::State w{};
    w.current = {1.5, -.65};
    w.wind = {-7, 4};
    std::cout << std::setprecision(17);
    auto water = [](double x, double z){ return std::sin(x / 4) * .27 + std::cos(z / 3) * .18; };
    h.Pilot(.1, 0, 0, w, water);
    assert(!h.Underway && h.Elapsed == 0 && h.Target().x == 0);
    for (int i = 0; i < 360; i++) {
        h.Pilot(i == 98 ? .18 : i % 2 ? 1.0 / 45 : 1.0 / 72, i < 190 ? 1 : -1, i < 61 ? -1 : i < 154 ? 1 : 0, w, water);
        if (i % 60 == 59) for (double v : {h.X, h.Y, h.Z, h.Pitch, h.Roll, h.Heading, h.Speed, h.Elapsed, h.Target().x, h.Target().z})
            std::cout << v << " ";
    }
    GameBrainWeather::Region basin{2, 2, -60, -60, 60, 60, {5,5,5,5}};
    h.basin = &basin;
    h.chart.moored = true;
    h.buildings.resize((361 * 361 + 7) / 8);
    int cell = (180 - 8) * 361 + 180;
    h.buildings[cell >> 3] = 1 << (cell & 7);
    auto flat = [](double, double){ return 0.; };
    h.Reset(0);
    for (int i = 0; i < 180; i++) h.Advance(1.0 / 60, 1, 0, {}, flat);
    assert(h.Grounded && h.Z > -6 && h.Z <= -5.7 && h.Speed == 0);
    for (int i = 0; i < 60; i++) h.Advance(1.0 / 60, -1, 0, {}, flat);
    assert(!h.Grounded && h.Z >= -5);
    h.Reset(0);
    h.Z = -44;
    h.Vx = 4;
    w = {};
    w.current.east = 4;
    h.Advance(.1, 0, 0, w, flat);
    assert(h.Alongside == 0 && h.Speed >= 3 && h.Target().x == 0);
    h.Vx = 0;
    for (int i = 0; i < 5; i++) h.Advance(.1, 0, 0, {}, flat);
    assert(h.Aboard == 1 && h.Target().x == 20);
    h.X = 20;
    for (int i = 0; i < 5; i++) h.Advance(.1, 0, 0, {}, flat);
    assert(h.Finished() && h.Aboard == 2);
    h.Reset(0);
    assert(!h.Underway && h.Aboard == 0 && h.Elapsed == 0 && h.Target().z == -44);
}`);
  const binary = join(root, process.platform === 'win32' ? 'probe.exe' : 'probe');
  await run(compiler, ['-std=c++20', '-Wall', '-Wextra', '-Werror', '-I', source, 'probe.cpp', '-o', binary], { cwd: root });
  compare((await run(binary, [], { cwd: root })).stdout);
});
