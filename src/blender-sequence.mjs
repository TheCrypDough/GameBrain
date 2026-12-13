import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blenderSceneWriter } from './blender-scene.mjs';
import { environmentWaves, loadCoastalWaves, loadRegionalWater, sampleEnvironment, sampleWater } from './environment-sampler.mjs';
import { withPinnedEnvironment } from './environment-source.mjs';
import { shotPose } from './environment/three/camera-move.mjs';
import { trafficClock } from './environment/three/traffic.mjs';
import { cameraSequenceSource } from './flight-source.mjs';
import { StudioError } from './studio-fields.mjs';

const fps = 24;
const script = fileURLToPath(new URL('./blender/assemble-sequence.py', import.meta.url));

export function sequenceFrames({ sequence, profile, second, origin, geo }, coast, region) {
  const water = origin.up + profile.waterLevel;
  const waves = environmentWaves(profile.seed, origin.east, origin.north);
  const [x, y] = geo ? [0, 0] : [-7, -4];
  const tilt = value => Math.max(-.42, Math.min(.42, value));
  const point = p => [origin.east + p.east, origin.north + p.north, water + p.height];
  const frames = [], cuts = [];
  for (const { plan, alternate } of sequence.shots) {
    const forecast = alternate ? second : profile;
    cuts.push(frames.length + 1);
    // The cut owns the first frame of the next take. Never duplicate a closing pose.
    const count = plan.duration * fps;
    for (let i = 0; i < count; i++) {
      const { eye, target } = shotPose(plan, i / count);
      const seconds = plan.cue + i / fps;
      const state = sampleEnvironment(forecast, seconds);
      const { rain, visibility, waveHeight, driftEast, driftNorth, windChop } = state;
      const height = (a, b) => sampleWater(forecast, waves, state, a, b, coast, region);
      // Separate travelling waves into six fixed mesh shapes and their time-varying weights.
      const swell = waves.flatMap((wave, band) => {
        const phase = wave.waveNumber * (wave.east * driftEast + wave.north * driftNorth) + wave.radiansPerSecond * seconds;
        const amplitude = (waveHeight * wave.share + (band === 2 ? windChop : 0)) / 2;
        return [amplitude * Math.cos(phase), -amplitude * Math.sin(phase)];
      });
      frames.push({ eye: point(eye), target: point(target), time: seconds, rain, visibility, waveHeight, driftEast, driftNorth,
        swell, buoy: [origin.up + height(x, y) + .13, tilt((height(x, y + .55) - height(x, y - .55)) * .62),
          -tilt((height(x + .44, y) - height(x - .44, y)) * .74)],
        traffic: trafficClock(forecast.keyframes, seconds) });
    }
  }
  return { fps, water, waves, cuts, frames, sequence, origin: [origin.east, origin.north],
    buoy: [origin.east + x, origin.north + y], span: geo?.placement.span ?? 56 };
}

export function blenderSequenceWriter(executable) {
  const write = blenderSceneWriter(executable, script);
  return async ({ scratch, directory }, source, { credit, rights }, fingerprint) => {
    const spec = join(scratch, 'sequence.json');
    const path = join(scratch, 'sequence.blend');
    const { geo } = source;
    const coast = geo?.coastalWaves && loadCoastalWaves(await readFile(join(directory, 'coastal-waves.bin')), geo.coastalWaves);
    const region = geo?.regionalWater && loadRegionalWater(await readFile(join(directory, 'regional-water.bin')), geo.regionalWater);
    const data = sequenceFrames(source, coast, region);
    await writeFile(spec, JSON.stringify({ ...data, credit, rights, fingerprint }), { flag: 'wx', mode: 0o600 });
    const version = await write(scratch, path, [spec, directory, path]);
    return { path, version, cuts: data.cuts, frames: data.frames.length };
  };
}

export function createBlenderSequenceIntake({ executable, scratchRoot, libraryFiles }) {
  const write = blenderSequenceWriter(executable);
  let busy = false;
  return async ({ build, webBuilds, fields, selection, check, reuse, save }) => {
    if (busy) throw new StudioError('Another Blender sequence is being assembled. Try again shortly.', 409);
    busy = true;
    try {
      const source = await cameraSequenceSource(build, webBuilds, fields);
      const p = build.provenance;
      const fingerprint = createHash('sha256').update(JSON.stringify([1, fields.manifest, source.sequence])).digest('hex');
      check();
      const existing = reuse(fingerprint);
      if (existing) {
        await libraryFiles.verify(existing);
        check();
        return save({ fingerprint });
      }
      return await withPinnedEnvironment({ selection, libraryFiles, scratchRoot }, async staged => {
        if (Object.entries(staged.files).some(([name, hash]) => p.files[name] !== hash)) {
          throw new StudioError('The pinned kit differs from this camera revision.', 409);
        }
        let result;
        try { result = await write(staged, source, p, fingerprint); }
        catch { throw new StudioError('Blender could not assemble the sequence. Check the native Blender installation and the pinned world.', 409); }
        await webBuilds.verify(build);
        const { path, version, cuts, frames } = result;
        return await libraryFiles.retainFilePair({ path, filename: 'sequence-' + fingerprint.slice(0, 12) + '.blend' }, null, snapshot => {
          check();
          return save({ fingerprint, version, cuts, frames, frame: source.sequence.shots[0].plan.frame }, snapshot);
        });
      });
    } finally { busy = false; }
  };
}
