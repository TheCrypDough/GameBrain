import { limitedBody } from './provider-http.mjs';
import { StudioError } from './studio-fields.mjs';

// Fixed public technical references for this lesson. Only a known property
// can produce a note. No remote markup, script or free text goes to a model.
const blender = {
  label: 'Blender 5.3 · glTF sampling',
  url: 'https://docs.blender.org/manual/en/5.3/addons/scene_gltf2.html',
  check: text => /<title>glTF 2\.0[^<]{0,32}Blender 5\.3 Manual<\/title>/u.test(text) &&
    /<dt>Sampling Rate<\/dt>\s*<dd><p>How often to evaluate animated values \(in frames\)/u.test(text),
  fact: 'The glTF exporter measures the sampling interval in frames. Check this separately from the destination’s import rate.'
};

const references = new Map([
  ['godot-specialist', {
    label: 'Godot 4.8 stable · GLTFDocument.generate_scene',
    url: 'https://raw.githubusercontent.com/godotengine/godot/4.8-stable/modules/gltf/doc_classes/GLTFDocument.xml',
    source: 'https://github.com/godotengine/godot/blob/4.8-stable/modules/gltf/doc_classes/GLTFDocument.xml',
    check(text) {
      const method = text.match(/<method name="generate_scene">([\s\S]{0,2400}?)<\/method>/u)?.[1];
      return text.includes('<class name="GLTFDocument"') && method &&
        /<param index="1" name="bake_fps" type="float" default="30"\s*\/>/u.test(method) &&
        method.includes('[param bake_fps] parameter overrides the bake_fps in [param state]');
    },
    fact: 'In a runtime import, generate_scene defaults to 30 frames per second. Its bake_fps argument overrides the rate in GLTFState.'
  }],
  ['unity-specialist', {
    label: 'Unity 6000.7 · AnimationClip.frameRate',
    url: 'https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/animationclip/framerate',
    check: text => /<title>frameRate [^<]{1,8} AnimationClip [^<]{1,8} 6000\.7 [^<]{1,8} Unity Editor<\/title>/u.test(text) &&
      text.includes('Frame rate at which keyframes are sampled. (Read Only)'),
    fact: 'AnimationClip.frameRate reports the keyframe sampling rate. It is read-only.'
  }],
  ['unreal-specialist', {
    label: 'Unreal Engine 5.9 · Animation Sequences',
    url: 'https://dev.epicgames.com/documentation/en-us/unreal-engine/animation-sequences-in-unreal-engine?application_version=5.9',
    check: text => /<title>Animation Sequences in Unreal Engine \| Unreal Engine 5\.9 Documentation/u.test(text) &&
      /Animation Sequence contains keyframes that specify the position, rotation, and scale of the Skeletal Mesh/u.test(text),
    fact: 'An Animation Sequence can key skeletal position, rotation and scale. Check which transforms your character uses before comparing playback.'
  }],
  ['three-js-specialist', {
    label: 'Three.js r188 · AnimationMixer.setTime',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/r188/src/animation/AnimationMixer.js',
    source: 'https://github.com/mrdoob/three.js/blob/r188/src/animation/AnimationMixer.js',
    check: text => /class AnimationMixer extends/u.test(text) &&
      /AnimationMixer#timeScale[\s\S]{0,140}time - The time to set in seconds\.[\s\S]{0,160}setTime\(\s*time\s*\)[\s\S]{0,450}\._loopCount\s*=\s*-\s*1\s*;[\s\S]{0,200}return this\.update\(\s*time\s*\)/u.test(text),
    fact: 'AnimationMixer.setTime takes seconds and applies timeScale. It resets earlier loops before seeking. Visit the same pose twice after a reversal.'
  }],
  ['blender-build-specialist', blender],
  ['blender-camera-and-shots-specialist', blender]
]);

export function timingReference(roleId) {
  const entry = references.get(roleId);
  if (!entry) return;
  return { label:entry.label, host:new URL(entry.url).hostname, source:entry.source ?? entry.url };
}

// An editable citation is still a creator-supplied note. Use the specific
// method in advice only while its public source and exact fact are present.
export function timingNote(roleId, note) {
  const item = references.get(roleId);
  if (!item || typeof note !== 'string') return false;
  if (note.includes((item.source ?? item.url) + '\n' + item.fact)) return true;
  // A saved study still cites its own release. Never attribute the reset to r187.
  return roleId === 'three-js-specialist' &&
    note.includes('https://github.com/mrdoob/three.js/blob/r187/src/animation/AnimationMixer.js\n' +
      'AnimationMixer.setTime takes seconds. The mixer applies timeScale, so include that setting in an exact-time comparison.');
}

export async function readTimingReference(roleId, request = fetch) {
  const item = references.get(roleId);
  if (!item) throw new StudioError('Choose a specialist with a timing reference.');
  try {
    const response = await request(item.url, { redirect:'error', credentials:'omit',
      headers:{ 'User-Agent':'GameBrain Studio', Accept:'text/html,text/plain,application/xml' },
      signal:AbortSignal.timeout(10000) });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error();
    }
    const parts = [];
    for await (const part of limitedBody(response.body, 2 * 1024 * 1024, 'Documentation')) parts.push(part);
    if (!item.check(Buffer.concat(parts).toString('utf8'))) throw new Error();
    return { ...timingReference(roleId), fact:item.fact, checked:new Date().toISOString().slice(0,10) };
  } catch {
    throw new StudioError('The publisher page was unavailable or changed. Check the reference directly.', 502);
  }
}
