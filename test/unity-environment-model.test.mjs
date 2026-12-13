import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFile, cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { environmentDefaults } from '../src/environment-kit.mjs';
import { flightProbe } from '../fixtures/flight-probe.mjs';
import { buildRegionalWater } from '../src/regional-water.mjs';
import { loadRegionalWater, sampleRegionalDepth } from '../src/environment-sampler.mjs';
import { environmentWaves, loadCoastalWaves, sampleEnvironment, sampleWater, sampleWind, stormCoverage, stormFlash,
  stormStrike } from '../src/environment-sampler.mjs';

const executable = process.env.GAMEBRAIN_TEST_DOTNET;
const shaderIncludes = process.env.GAMEBRAIN_TEST_UNITY_SHADER_INCLUDES;

test('Unity portable C# weather and coastal math agree with the JavaScript timeline', {
  skip: !executable && 'Set an absolute .NET 10 SDK executable path.', timeout: 60_000
}, async t => {
  const path = await mkdtemp(join(tmpdir(), 'gamebrain-unity-math-'));
  t.after(() => rm(path, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 }));
  const model = join(path, 'model');
  await mkdir(model);
  for (const file of ['EnvironmentModel.cs', 'FlightRules.cs']) {
    await copyFile(new URL('../src/environment/unity/' + file, import.meta.url), join(model, file));
  }
  await writeFile(join(path, 'NuGet.Config'), '<configuration><packageSources><clear/>'
    + '<add key="nuget.org" value="https://api.nuget.org/v3/index.json"/></packageSources></configuration>');
  await writeFile(join(model, 'Model.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup>'
    + '<TargetFramework>netstandard2.1</TargetFramework><LangVersion>9</LangVersion></PropertyGroup></Project>');
  await writeFile(join(path, 'Harness.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType>'
    + '<TargetFramework>net10.0</TargetFramework><EnableDefaultCompileItems>false</EnableDefaultCompileItems>'
    + '</PropertyGroup><ItemGroup><Compile Include="Program.cs"/><ProjectReference Include="model/Model.csproj"/></ItemGroup></Project>');
  await writeFile(join(path, 'Program.cs'), `using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using GameBrain.EnvironmentKit;

var input = JsonDocument.Parse(File.ReadAllText(args[0])).RootElement;
var profile = JsonSerializer.Deserialize<EnvironmentProfile>(input.GetProperty("profile").GetRawText(),
    new JsonSerializerOptions { IncludeFields = true });
var road = new CityLoop { points = new double[] { 0,1,2,3, 2,3,4,5, 6,1,2,3 } };
var squall = new[] { new Keyframe(), new Keyframe { at = 10, rain = 92 }, new Keyframe { at = 20 } };
if (Math.Abs(TrafficPlan.Clock(squall, 20) - 14.3) > 1e-8) throw new Exception("Rain threshold mismatch.");
if (road.Sample(7) != (2d,3d,4d) || road.Sample(-2) != road.Sample(1)
    || Math.Abs(TrafficPlan.Clock(profile.keyframes, 15) - 15 * (1 - .19 * 42 / 46)) > 1e-8)
    throw new Exception("Unexpected route phase or traffic clock.");
var coast = new CoastalField(File.ReadAllBytes(args[1]), 3, 64);
var layout = JsonSerializer.Deserialize<SceneData>(input.GetProperty("layout").GetRawText(),
    new JsonSerializerOptions { IncludeFields = true });
var depths = File.ReadAllBytes(args[2]);
var region = new RegionalField(depths, layout);
if (!region.CanEnter(-80, 0, -2, profile.waterLevel) || region.CanEnter(72, 0, -2, profile.waterLevel)
    || region.CanEnter(0, 0, double.NegativeInfinity, 0) || region.CanEnter(0, 0, 8, 0))
    throw new Exception("Navigation did not respect disconnected water, missing ground or buildings.");
depths[8] ^= 1;
try { _ = new RegionalField(depths, layout); throw new Exception("A damaged field was accepted."); }
catch (ArgumentException) {}
var water = EnvironmentModel.Waves(profile.seed, 117.25, -382.75);
var bed = new double[7];
var values = input.GetProperty("samples").EnumerateArray().Select(sample => {
    var values = sample.EnumerateArray().Select(item => item.GetDouble()).ToArray();
    var state = EnvironmentModel.Sample(profile, values[0]);
    var local = EnvironmentModel.LocalWind(profile.seed, state, values[1], values[2]);
    return new[] { state.WindEast, state.WindNorth, state.Rain, state.Visibility, state.WindChop, state.DriftEast,
        state.DriftNorth, state.WindDriftEast, state.WindDriftNorth,
        EnvironmentModel.Water(profile.waterLevel, water, state, values[1], values[2]),
        EnvironmentModel.Water(profile.waterLevel, water, state, values[1], values[2], coast, bed),
        EnvironmentModel.Cover(profile.storm, state), local.East, local.North, region.Depth(values[1], values[2]),
        EnvironmentModel.Water(profile.waterLevel, water, state, values[1], values[2], coast, bed, region),
        EnvironmentModel.Water(profile.waterLevel, water, state, values[1], values[2], region: region) };
});
var lightning = Enumerable.Range(0, 14).Select(index => {
    var strike = EnvironmentModel.Lightning(profile, index);
    return strike.HasValue ? new[] { strike.Value.Time, strike.Value.East, strike.Value.North, strike.Value.Up, strike.Value.Tilt,
        strike.Value.Strength, EnvironmentModel.Flash(strike, strike.Value.Time + .16) } : null;
});
var course = JsonSerializer.Deserialize<FlightScene>(input.GetProperty("layout").GetRawText(),
    new JsonSerializerOptions { IncludeFields = true }).flight;
var run = new FlightRun();
var flight = input.GetProperty("inputs").EnumerateArray().Select(frame => {
    if (frame[3].GetInt32() == 1) run = new FlightRun();
    var wind = EnvironmentModel.LocalWind(profile.seed, EnvironmentModel.Sample(profile, run.Elapsed), run.East, run.North);
    run.Advance(course, frame[0].GetDouble(), frame[1].GetDouble(), wind.East, wind.North, frame[2].GetDouble());
    return new[] { run.East, run.North, run.EastSpeed, run.NorthSpeed, run.Elapsed, run.Reached, (int)run.Status };
});
Console.WriteLine("UNITY_MATH " + JsonSerializer.Serialize(new { values, lightning, flight }));
`);
  const profile = { ...environmentDefaults, waterLevel: .2, storm: { base: 430, depth: 600, clearCoverage: .22, thunder: true } };
  const samples = [0, 8.731, 15, 27.11, 35, 50, 76.8].flatMap(time =>
    [[-41.7, 23.4], [7.55, -1.22], [24.3, 31.8], [29, 3], [-80, 0], [72, 0], [-120, -40], [0, 41], [44, 0]]
      .map(([east, north]) => [time, east, north]));
  const field = buildRegionalWater({ westMeters: -120, eastMeters: 80, southMeters: -40, northMeters: 40, metersPerSample: 2 },
    { east: 0, north: 0 }, 0, (x, y) => x === 48 ? 1 : -Math.max(.12, 1 - x / 50 + y / 200));
  const region = loadRegionalWater(field.bytes, field.record);
  const layout = { west: -120, right: 80, south: -40, top: 40, regionalColumns: field.record.columns,
    regionalRows: field.record.rows, regionalSha256: field.record.sha256 };
  const { inputs, course, expected } = flightProbe(profile);
  layout.flight = { ...course, ...course.bounds, gates: course.gates.map(([east, north]) => ({ east, north })) };
  await writeFile(join(path, 'inputs.json'), JSON.stringify({ profile, samples, layout, inputs }));
  await writeFile(join(path, 'regional.bytes'), field.bytes);
  const bytes = Buffer.alloc(288);
  for (let i = 0; i < 9; i++) {
    const phase = [i / 7 - .16, i * .06, i * .071, i * .08];
    const gain = [1 + i * .03, .6 + i * .04, 1 - i * .03, 0];
    phase.forEach((value, channel) => bytes.writeFloatLE(value, (i * 4 + channel) * 4));
    gain.forEach((value, channel) => bytes.writeFloatLE(value, (36 + i * 4 + channel) * 4));
  }
  await writeFile(join(path, 'coastal.bytes'), bytes);
  const { stdout } = await promisify(execFile)(executable,
    ['run', '--project', join(path, 'Harness.csproj'), '--', join(path, 'inputs.json'), join(path, 'coastal.bytes'), join(path, 'regional.bytes')],
    { cwd: path, timeout: 50_000, windowsHide: true, env: { ...process.env, DOTNET_CLI_HOME: path, NUGET_PACKAGES: join(path, 'packages'),
      DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' } });
  const probe = JSON.parse(/^UNITY_MATH (.+)$/mu.exec(stdout)[1]);
  const coast = loadCoastalWaves(bytes, { schema: 1, samples: 3, span: 64 });
  const waves = environmentWaves(profile.seed, 117.25, -382.75);
  function equal(actual, expected) {
    assert.equal(actual.length, expected.length);
    actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-7, `${value} differs from ${expected[index]}`));
  }
  assert.equal(probe.values.length, samples.length);
  assert.equal(probe.flight.length, expected.length);
  expected.forEach((state, index) => equal(probe.flight[index], state));
  t.diagnostic(`${inputs.length} C# flight steps matched the browser through the finish and timeout.`);
  samples.forEach(([time, east, north], index) => {
    const state = sampleEnvironment(profile, time);
    const local = sampleWind(profile, state, east, north);
    equal(probe.values[index], [state.windEast, state.windNorth, state.rain, state.visibility, state.windChop,
      state.driftEast, state.driftNorth, state.windDriftEast, state.windDriftNorth, sampleWater(profile, waves, state, east, north),
      sampleWater(profile, waves, state, east, north, coast), stormCoverage(profile.storm, state), local.east, local.north,
      sampleRegionalDepth(region, east, north), sampleWater(profile, waves, state, east, north, coast, region),
      sampleWater(profile, waves, state, east, north, null, region)]);
  });
  assert.equal(probe.lightning.length, 14);
  probe.lightning.forEach((output, index) => {
    const strike = stormStrike(profile, index);
    if (strike === null) assert.equal(output, null);
    else equal(output, [strike.time, strike.east, strike.north, strike.up, strike.tilt, strike.strength,
      stormFlash(strike, strike.time + .16)]);
  });
  t.diagnostic(`${samples.length} weather and nearshore points and ${probe.lightning.length} storm slots matched.`);
});

test('Unity environment shader programs compile with the official D3D11 includes', {
  skip: (process.platform !== 'win32' || !executable || !shaderIncludes) && 'Set a Windows .NET 10 SDK and the pinned Unity CGIncludes directory.',
  timeout: 40_000
}, async t => {
  const path = await mkdtemp(join(tmpdir(), 'gamebrain-unity-shaders-'));
  t.after(() => rm(path, { recursive: true, force: true, maxRetries: 4, retryDelay: 75 }));
  const includes = join(path, 'CGIncludes');
  await cp(shaderIncludes, includes, { recursive: true });
  await copyFile(new URL('./fixtures/unity-shader-probe.cs', import.meta.url), join(path, 'Program.cs'));
  await writeFile(join(path, 'Probe.csproj'), '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType>'
    + '<TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>');
  const shaders = fileURLToPath(new URL('../src/environment/unity/', import.meta.url));
  const { stdout } = await promisify(execFile)(executable, ['run', '--project', join(path, 'Probe.csproj'), '--', shaders, includes],
    { cwd: path, timeout: 30_000, windowsHide: true, env: { ...process.env, DOTNET_CLI_HOME: path,
      DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' } });
  assert.equal(stdout.match(/^\w+(?: instanced)? [vp]s_5_0 compiled\s*$/gmu)?.length, 8, stdout);
  t.diagnostic('Water, storm and both foliage variants compiled as D3D11 vertex and pixel programs.');
});
