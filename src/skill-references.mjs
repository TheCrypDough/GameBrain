import { readFileSync } from 'node:fs';

const games = { folder: 'awesome-gamedev-agent-skills', license: 'Apache 2.0',
  source: 'https://github.com/gamedev-skills/awesome-gamedev-agent-skills/tree/70affc740b0922045f13f673e582c9605b3e7069' };
const blender = { folder: 'blender-skills', license: 'MIT',
  source: 'https://github.com/arjun988/blender-skills/tree/7b6c2b12b00c9774d4e504f785db32ce9761f250' };

// Each package and every page are explicitly reviewed. This reader serves
// escaped source to the creator. Nothing here becomes a model instruction.
const sources = new Map([
  ['gameplay-designer', { family: games, name: 'game-feel', title: 'Feedback for player actions',
    note: 'Trigger the response from a real state change. Keep movement and collision independent of decorative effects.',
    upstream: 'skills/disciplines/game-feel', files: ['SKILL.md', 'references/feedback-recipes.md'] }],
  ['rpg-specialist', { family: games, name: 'rpg', title: 'RPG stats, equipment and pacing',
    note: 'Track each bonus by its source. Removing one of two identical items should reverse only its own contribution.',
    upstream: 'skills/genres/rpg', files: ['SKILL.md', 'references/stats-combat-quests.md'] }],
  ['animator', { family: blender, name: 'animation', title: 'Blender animation',
    note: 'Compare the first and last pose of a loop and decide where forward movement is owned before export.',
    upstream: '.claude/skills/animation', files: ['SKILL.md', 'references/combat-animation.md', 'references/walk-cycle.md'] }],
  ['blender-camera-and-shots-specialist', { family: blender, name: 'camera-cinematography', title: 'Blender camera craft',
    note: 'Check the opening, midpoint and final composition with the intended aspect ratio and a clear subject silhouette.',
    upstream: '.claude/skills/camera-cinematography', files: ['SKILL.md', 'references/camera-move-library.md', 'references/dof-guide.md', 'references/lens-and-composition.md'] }],
  ['cloth-and-deformation-specialist', { family: blender, name: 'cloth-sim', title: 'Blender cloth simulation',
    note: 'Let the fabric settle before the first visible frame. Check the transition from a pinned region to loose folds.',
    upstream: '.claude/skills/cloth-sim', files: ['SKILL.md', 'references/bake-targets.md', 'references/cloth-settings-presets.md', 'references/pin-and-collide.md'] }],
  ['lighting-artist', { family: blender, name: 'lighting', title: 'Blender lighting',
    note: 'Rotate an environment light to find the dominant source. Add fill only after checking how much detail is lost in shadow.',
    upstream: '.claude/skills/lighting', files: ['SKILL.md', 'references/cinematic-light-rigs.md', 'references/horror-lighting-setups.md'] }],
  ['physics-engineer', { family: blender, name: 'physics-sim', title: 'Blender physics',
    note: 'Compare the moving collider with a simpler shape at the same scale before increasing simulation detail.',
    upstream: '.claude/skills/physics-sim', files: ['SKILL.md', 'references/destruction-pipeline.md', 'references/rigid-body-presets.md', 'references/sim-bake-checklist.md'] }],
  ['foliage-physics-specialist', { family: blender, name: 'vegetation-artist', title: 'Blender vegetation',
    note: 'Keep the plant base fixed and check how a shared gust reads on the simplified distant canopy.',
    upstream: '.claude/skills/vegetation-artist', files: ['SKILL.md', 'references/leaf-atlas.md', 'references/tree-lod.md', 'references/wind-vertex-colors.md'] }],
  ['voxel-specialist', { family: blender, name: 'voxel-style', title: 'Blender voxel art',
    note: 'Set a fixed grid spacing and compare the silhouette in several orthographic views before adding surface detail.',
    upstream: '.claude/skills/voxel-style', files: ['SKILL.md', 'references/voxel-characters.md', 'references/voxel-grid.md'] }]
]);

export function skillReference(roleId) {
  const entry = sources.get(roleId);
  if (!entry) return;
  const {family, name, title, note, upstream, files} = entry;
  const root = new URL(`../third_party/skill-references/${family.folder}/${name}/`,import.meta.url);
  return {name, title, note, license:family.license, source:family.source+'/'+upstream,
    pages:files.map(file=>({ file, text: readFileSync(new URL(file,root),'utf8') }))};
}
