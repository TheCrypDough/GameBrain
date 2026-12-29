import { rolePractice } from './role-skills.mjs';

// Only the private role page offers an external link. Nothing is fetched when
// a lesson opens. The selected project may use a different engine release.
const manuals = new Map([
  ['cartoon-performance-animator', ['OpenToonz · Drawing levels','https://opentoonz.readthedocs.io/en/latest/drawing_animation_levels.html']],
  ['anime-episode-director', ['OpenToonz · Xsheet and timeline','https://opentoonz.readthedocs.io/en/latest/working_in_xsheet.html']],
  ['feature-animation-director', ['Blender · In-betweens','https://docs.blender.org/manual/en/latest/animation/in_betweens.html']],
  ['photoreal-integration-supervisor', ['Blender · Camera solve','https://docs.blender.org/manual/en/3.6/movie_clip/tracking/clip/toolbar/solve.html']],
  ['futurist-designer', ['Unreal Engine · Material instances','https://dev.epicgames.com/documentation/en-us/unreal-engine/instanced-materials-in-unreal-engine']],
  ['stop-motion-animator', ['Dragonframe · Animation tools','https://www.dragonframe.com/dragonframe-software/']],
  ['virtual-production-supervisor', ['Unreal Engine · In-camera VFX','https://dev.epicgames.com/documentation/en-us/unreal-engine/incamera-vfx-quick-start-for-unreal-engine']],
  ['pixel-artist', ['Godot · Multiple resolutions','https://docs.godotengine.org/en/stable/tutorials/rendering/multiple_resolutions.html']],
  ['low-poly-artist', ['Blender · Mesh shading','https://docs.blender.org/manual/en/latest/scene_layout/object/editing/shading.html']],
  ['paper-cutout-animator', ['OpenToonz · Cutout animation','https://opentoonz.readthedocs.io/en/latest/creating_cutout_animation.html']],
  ['motion-graphics-designer', ['Remotion · Interpolation','https://www.remotion.dev/docs/interpolate']],
  ['real-time-strategy-specialist', ['Godot · Navigation agents','https://docs.godotengine.org/en/stable/tutorials/navigation/navigation_using_navigationagents.html']],
  ['turn-based-tactics-specialist', ['Godot · AStarGrid2D','https://docs.godotengine.org/en/stable/classes/class_astargrid2d.html']],
  ['puzzle-designer', ['Godot · UndoRedo','https://docs.godotengine.org/en/stable/classes/class_undoredo.html']],
  ['survival-game-specialist', ['Unreal Engine · Gameplay Effects','https://dev.epicgames.com/documentation/en-us/unreal-engine/gameplay-effects-for-the-gameplay-ability-system-in-unreal-engine']],
  ['roguelike-specialist', ['Godot · Random number generator','https://docs.godotengine.org/en/stable/classes/class_randomnumbergenerator.html']],
  ['racing-game-specialist', ['Unity · Wheel Collider setup','https://docs.unity3d.com/6000.0/Documentation/Manual/WheelColliderTutorial.html']],
  ['inbetween-artist', ['OpenToonz · Drawing animation levels','https://opentoonz.readthedocs.io/en/latest/drawing_animation_levels.html']],
  ['animation-cleanup-artist', ['OpenToonz · Checking cleanup','https://opentoonz.readthedocs.io/en/latest/cleaning-up_scanned_drawings.html']],
  ['ink-and-paint-artist', ['OpenToonz · Painting animation levels','https://opentoonz.readthedocs.io/en/latest/painting_animation_levels.html']],
  ['background-painter', ['Krita · Painting with assistants','https://docs.krita.org/en/user_manual/painting_with_assistants.html']],
  ['2d-effects-animator', ['OpenToonz · Applying effects','https://opentoonz.readthedocs.io/en/latest/applying_special_fx.html']],
  ['animation-checker', ['OpenToonz · Working in the exposure sheet','https://opentoonz.readthedocs.io/en/latest/working_in_xsheet.html']],
  ['animation-supervisor', ['ScreenSkills · Directing animation','https://www.screenskills.com/job-profiles/browse/animation/production-management/director-animation/']],
  ['movement-director', ['One Dance UK · Movement direction','https://www.onedanceuk.org/programmes/careers-hub/movement-director']],
  ['motion-capture-specialist', ['OptiTrack · Data recording','https://docs.optitrack.com/motive/data-recording']],
  ['facial-animator', ['Epic · Audio driven facial animation','https://dev.epicgames.com/documentation/en-us/metahuman/audio-driven-animation']],
  ['gameplay-animator', ['Godot · Using AnimationTree','https://docs.godotengine.org/en/stable/tutorials/animation/animation_tree.html']],
  ['creature-animator', ['Animation Mentor · Quadruped walk','https://www.animationmentor.com/blog/tutorial-how-to-animate-a-quadruped-walk-cycle/']],
  ['npc-behavior-engineer', ['Epic · Smart Object slot claims','https://dev.epicgames.com/documentation/unreal-engine/smart-objects-in-unreal-engine---overview']],
  ['stealth-action-specialist', ['Epic · Debugging AI sight and hearing','https://dev.epicgames.com/documentation/en-us/unreal-engine/ai-debugging-in-unreal-engine']],
  ['progression-designer', ['Unity Analytics · Progression funnels','https://docs.unity.com/en-us/analytics/funnels/funnels']],
  ['sidescroller-specialist', ['Godot · Physics ticks and displayed frames','https://docs.godotengine.org/en/stable/tutorials/physics/interpolation/physics_interpolation_introduction.html']],
  ['level-designer', ['Games User Research · Observing player choices','https://gamesuserresearch.com/choose-the-right-playtest-method/']],
  ['sound-effects-designer', ['Xbox · Clarity of important audio cues','https://learn.microsoft.com/en-us/xbox/accessibility/xbox-accessibility-guidelines/105']],
  ['casting-director', ['Spotlight · Casting directors on self-tapes','https://www.spotlight.com/news-and-advice/the-essentials/self-taping-tips-from-casting-directors/']],
  ['makeup-designer', ['ScreenSkills · Hair and make-up continuity','https://www.screenskills.com/skills-checklists/scripted-film-and-tv/hair-make-up-and-prosthetics-department/hair-and-make-up-artist-skills/']],
  ['cutaway-and-sequence-planner', ['Learn About Film · Matching action across cuts','https://learnaboutfilm.com/film-language/sequence/']],
  ['vfx-artist', ['Epic Developer Community · Particle opacity','https://dev.epicgames.com/community/learning/tutorials/VEvX/unreal-engine-niagara-examples-pack-smoke-and-fire-sprites-material']],
  ['cinematics-editorial-lead', ['Learn About Film · Direction and eyelines','https://learnaboutfilm.com/film-language/sequence/180-degree-rule/']],
  ['world-model-and-backdrop-specialist', ['Adobe · Parallax and depth layers','https://helpx.adobe.com/ph_fil/after-effects/how-to/animate-picture.html']],
  ['controls-designer', ['Unity Input System 1.14 · Interactions','https://docs.unity3d.com/Packages/com.unity.inputsystem@1.14/manual/Interactions.html']],
  ['cloth-and-deformation-specialist', ['Blender 5.3 · Cloth collisions','https://docs.blender.org/manual/en/5.3/physics/cloth/settings/collisions.html']],
  ['environment-simulation-lead', ['Blender 5.0 · Force fields','https://docs.blender.org/manual/en/5.0/physics/forces/force_fields/introduction.html']],
  ['color-gradients-specialist', ['Blender 5.0 · Dithering','https://docs.blender.org/manual/en/5.0/render/output/properties/post_processing.html']],
  ['city-generation-specialist', ['SUMO · Vehicle types and routes','https://sumo.dlr.de/docs/Definition_of_Vehicles%2C_Vehicle_Types%2C_and_Routes.html']],
  ['ui-ux-accessibility-lead', ['W3C · Non-text contrast','https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast']],
  ['rendering-and-shader-specialist', ['Unreal Engine · Temporal Super Resolution','https://dev.epicgames.com/documentation/unreal-engine/temporal-super-resolution-in-unreal-engine']],
  ['steam-release-specialist', ['Steamworks · Private branches','https://partner.steamgames.com/doc/store/application/branches']],
  ['ios-release-specialist', ['Apple · Simulators and physical devices','https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices']],
  ['film-delivery-specialist', ['FFprobe · Streams, packets and frames','https://ffmpeg.org/ffprobe.html']],
  ['unity-specialist', ['Unity 6.0 · Domain reload','https://docs.unity3d.com/6000.0/Documentation/Manual/domain-reloading.html']],
  ['unreal-specialist', ['Unreal Engine · Camera cuts','https://dev.epicgames.com/documentation/unreal-engine/creating-camera-cuts-using-sequencer-in-unreal-engine']],
  ['godot-specialist', ['Godot · Signal connections','https://docs.godotengine.org/en/stable/classes/class_signal.html']],
  ['three-js-specialist', ['Three.js · Disposing of objects','https://threejs.org/manual/pages/how-to-dispose-of-objects.html']],
  ['bevy-specialist', ['Bevy · Applying deferred changes','https://docs.rs/bevy/latest/bevy/ecs/schedule/struct.ApplyDeferred.html']],
  ['brutal-specialist', ['BRUTAL · Framework source','https://github.com/ahwootech/BRUTAL']],
  ['phaser-specialist', ['Phaser · Keyboard input','https://docs.phaser.io/api-documentation/class/input-keyboard-keyboardplugin']],
  ['gamemaker-specialist', ['GameMaker · Key press edges','https://manual.gamemaker.io/monthly/en/GameMaker_Language/GML_Reference/Game_Input/Keyboard_Input/keyboard_check_pressed.htm']],
  ['construct-specialist', ['Construct 3 · Event selection','https://www.construct.net/en/make-games/manuals/construct-3/project-primitives/events/how-events-work']],
  ['defold-specialist', ['Defold · Input focus and dispatch','https://defold.com/manuals/input/']],
  ['gdevelop-specialist', ['GDevelop · Trigger conditions','https://wiki.gdevelop.io/gdevelop5/all-features/advanced-conditions/']],
  ['playcanvas-specialist', ['PlayCanvas · Asset registry','https://developer.playcanvas.com/user-manual/assets/asset-registry/']],
  ['babylon-js-specialist', ['Babylon.js · Camera input controls','https://doc.babylonjs.com/features/featuresDeepDive/cameras/customizingCameraInputs/']],
  ['roblox-studio-specialist', ['Roblox Studio · Scoring','https://create.roblox.com/docs/tutorials/use-case-tutorials/scripting/basic-scripting/score-points']],
  ['ren-py-specialist', ['Ren’Py · Persistent data','https://www.renpy.org/doc/html/persistent.html']],
  ['cocos-creator-specialist', ['Cocos Creator 3.8 · Event listeners','https://docs.cocos.com/creator/3.8/manual/en/engine/event/event-emit.html']],
  ['monogame-specialist', ['MonoGame · Game loop','https://docs.monogame.net/articles/getting_to_know/whatis/game_loop/index.html']],
  ['uefn-specialist', ['UEFN · Device event subscriptions','https://dev.epicgames.com/documentation/fortnite/coding-device-interactions-in-verse?lang=en-US']],
  ['o3de-specialist', ['O3DE · Prefab overrides','https://docs.o3de.org/docs/learning-guide/tutorials/entities-and-prefabs/override-a-prefab/']],
  ['web-game-specialist', ['MDN · Page visibility','https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API']],
  ['rpg-maker-specialist', ['RPG Maker MZ · Event pages','https://rpgmakerofficial.com/product/MZ_help-en/01_09_03.html']],
  ['blender-build-specialist', ['Blender 5.0 · Object origin','https://docs.blender.org/manual/en/5.0/scene_layout/object/origin.html']],
  ['blender-camera-and-shots-specialist', ['Blender · Cameras','https://docs.blender.org/manual/en/latest/render/cameras.html']]
]);

const related = new Map([
  ['npc-behavior-engineer', 'Two porters both grab the only available cart. How could I find out which one owns it and release it if that job is interrupted?'],
  ['stealth-action-specialist', 'A patrol aims at the player through a closed gate when a bottle breaks nearby. What should I record to separate sight from sound?'],
  ['progression-designer', 'Two players spend an hour fishing. Only one can afford the next boat. How should I compare their rewards and costs?'],
  ['controls-designer', 'A held button that closes a shop menu makes my character roll. How do I stop that without losing the next press?'],
  ['sidescroller-specialist', 'Our jump clears a platform at 60 fps but falls short at 30 fps. Which traces would tell us what changed?'],
  ['level-designer', 'First-time visitors follow the wrong path past a mural. What change could I test without rebuilding the junction?'],
  ['sound-effects-designer', 'The latch click disappears under a passing bus. How can I hear what masks the sound and keep the impact clear?'],
  ['cutaway-and-sequence-planner', 'An insert of the clock interrupts a hand lifting a glass. The glass jumps up on the return. Which frames should I match?'],
  ['vfx-artist', 'A cloud of dust hides the actor’s expression in the close shot. What could I compare while keeping the performance fixed?'],
  ['cinematics-editorial-lead', 'The car appears to reverse screen direction on the next shot. What should the board artist mark and the editor replay?']
]);

export function relatedPractice(roleId, e) {
  const question = related.get(roleId);
  return question ? `<div hidden id="related-draft">
    <p>${e(question)}</p>
    <button type="button" class="quiet">Prepare this question</button>
    <p class="muted" role="status">You can edit the question before sending.</p>
  </div>` : '';
}

export function practicePage(roleId, e, { conversation = false } = {}) {
  const { title, setup, steps } = rolePractice(roleId);
  const manual = conversation && manuals.get(roleId);
  const source = manual ? `<p class="muted">Compare this reference with your project and tool version.
    <a href="${e(manual[1])}" target="_blank" rel="noreferrer">${e(manual[0])} ↗</a></p>`
    : conversation && roleId === 'custom-engine-specialist' ? '<p class="muted">Check the project’s own build notes for this revision.</p>' : '';
  return `<details class="skill-practice"><summary>Try it · ${e(title)}</summary><p>${e(setup)}</p><details><summary>Example</summary><ol>${steps.map(s => `<li>${e(s)}</li>`).join('')}</ol></details>${source}${conversation ? `
    <div hidden id="practice-draft"><button type="button" class="quiet">Prepare a practice question</button>
      <p role="status" class="muted">Edit it in your conversation before sending. Your current draft stays safe.</p>
    </div>` : ''}</details>`;
}
