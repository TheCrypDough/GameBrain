import { limitedBody } from './provider-http.mjs';
import { StudioError } from './studio-fields.mjs';

// One public reference per engine. The Studio host only checks for the
// relevant terms on this fixed page. It never passes page text to a model.
const guides = {
  'unreal': {
    label: 'Unreal · Player controller',
    url: 'https://dev.epicgames.com/documentation/en-us/unreal-engine/BlueprintAPI/Input/SetInputModeGameOnly',
    anchors: ['player controller to respond', 'Set Input Mode Game Only'],
    fact: 'Set Input Mode Game Only directs input to the player controller.',
    trial: 'In a copy of the level, close the film overlay. Compare the first movement with and without Set Input Mode Game Only on that player. Does the menu still receive it?'
  },
  'unity': {
    label: 'Unity 6000.7 · Runtime UI',
    url: 'https://docs.unity.com/en-us/engine/6000.7/manual/uitoolkits/uielements/uie-support-for-runtime-ui/uie-render-runtime-ui/uie-runtime-event-system',
    anchors: ['Active Input Handling', 'UI Toolkit', 'EventSystem', 'Player settings'],
    fact: 'Active Input Handling in Player settings affects which input system supplies runtime UI events.',
    trial: 'Record Active Input Handling and the EventSystem in the scene. With the player action map unchanged, compare closing the panel with a pointer and with Submit. Does the first move reach the player exactly once?'
  },
  'godot': {
    label: 'Godot 4.8 · Input',
    url: 'https://docs.godotengine.org/en/4.8/classes/class_input.html',
    anchors: ['global input state', 'Control.accept_event', 'Viewport.set_input_as_handled', 'not affected', 'is_action_pressed'],
    fact: 'Input.is_action_pressed() reads global state even when a Control accepts an event or the viewport marks it handled.',
    trial: 'Hold the same action through the cut. Log the menu event and the result of Input.is_action_pressed separately. Compare with a version that waits for release before it will accept a new press.'
  },
  'three-js': {
    label: 'Three.js · Controls',
    url: 'https://threejs.org/docs/pages/Controls.html',
    anchors: ['enabled', 'responds to user input', 'Controls'],
    fact: 'Controls.enabled determines whether the controls respond to input.',
    trial: 'Disable player controls during the camera move. On the same frame in two runs, restore either the old controls or just the intended controls. Does one drag rotate exactly one camera?'
  },
  'bevy': {
    label: 'Bevy · Window focus',
    url: 'https://docs.rs/bevy/latest/bevy/input/struct.ButtonInput.html',
    anchors: ['Window focus', 'just_released', 'loses focus', 'just_pressed', 'regains focus'],
    fact: 'A held keyboard button can appear newly pressed when focus returns. Gamepad buttons have separate focus behavior.',
    trial: 'Hold the skip key, switch windows, then return. Compare just_pressed against a fresh key press. Repeat with a gamepad and log any extra action.'
  },
  'brutal': {
    label: 'BRUTAL · HelloGlfw sample',
    url: 'https://raw.githubusercontent.com/ahwootech/BRUTAL/main/samples/Hello/HelloGlfw.cs',
    source: 'https://github.com/ahwootech/BRUTAL/blob/main/samples/Hello/HelloGlfw.cs',
    anchors: ['window.OnKey', 'Glfw.PollEvents()'],
    fact: 'The project sample registers window.OnKey and polls events in the window loop.',
    trial: 'Keep Glfw.PollEvents running through the cut. In a test scene log the OnKey callback and its consumer before and after the transition. Does one new press reach only the player?'
  },
  'phaser': {
    label: 'Phaser 4.2 · JustDown',
    url: 'https://phaser.io/oss/docs/api-documentation/4.2.0/namespace/input-keyboard',
    anchors: ['JustDown', 'once per key press', 'released and pressed'],
    fact: 'JustDown consumes a new key press. A second check on that press does not get a second true result.',
    trial: 'Log which scene reads JustDown first as the overlay shuts. Compare two readers with one reader that routes the result. Does the next press reach only gameplay?'
  },
  'gamemaker': {
    label: 'GameMaker · Keyboard',
    url: 'https://manual.gamemaker.io/monthly/en/GameMaker_Language/GML_Reference/Game_Input/Keyboard_Input/keyboard_check_pressed.htm',
    anchors: ['keyboard_check_pressed', 'step the key is pressed down'],
    fact: 'keyboard_check_pressed is true on the step where the key becomes pressed.',
    trial: 'Show the Step number for ending the movie and for moving. Test a held skip key, then try keyboard_check_pressed with a fresh press. Does the handoff step trigger both actions?'
  },
  'construct': {
    label: 'Construct 3 · Keyboard',
    url: 'https://www.construct.net/en/make-games/manuals/construct-3/plugin-reference/keyboard',
    trial: 'In a copy of the event sheet compare Is key down with On key pressed. Hold Skip through the transition. Count actions before and after you release and press again.'
  },
  'defold': {
    label: 'Defold · Input focus',
    url: 'https://defold.com/manuals/input/',
    anchors: ['acquire_input_focus', 'release_input_focus', 'input stack', 'stop listening'],
    fact: 'Game objects join the input stack with acquire_input_focus and leave it with release_input_focus.',
    trial: 'Log which script receives input while a GUI covers the player. Release the GUI focus on exit and check the player and any collection proxy on the next action.'
  },
  'gdevelop': {
    label: 'GDevelop · Keyboard',
    url: 'https://wiki.gdevelop.io/gdevelop5/all-features/keyboard/',
    anchors: ['key just pressed', 'single frame', 'released to pressed'],
    fact: 'Key just pressed is true for the transition frame. Key pressed can remain true while held.',
    trial: 'Use a counter in a copy of the scene. Hold Skip across the last film frame. Compare Key pressed and Key just pressed, then release and tap once. Which events incremented the counter?'
  },
  'playcanvas': {
    label: 'PlayCanvas · Keyboard',
    url: 'https://api.playcanvas.com/engine/classes/Keyboard.html',
    anchors: ['wasPressed', 'isPressed', 'wasReleased', 'snapshot taken once per frame'],
    fact: 'wasPressed and wasReleased compare snapshots once per frame. A press and release in the same task can go unseen.',
    trial: 'At the last film frame log key events beside wasPressed. Compare a quick tap with a press held across a frame. Did the event arrive without a change in the sampled state?'
  },
  'babylon-js': {
    label: 'Babylon.js · Camera controls',
    url: 'https://doc.babylonjs.com/features/featuresDeepDive/cameras/customizingCameraInputs',
    anchors: ['detachControl', 'attachControl'],
    fact: 'Camera inputs can be connected with attachControl and disconnected with detachControl.',
    trial: 'Switch from the film camera to the player twice. Detach the outgoing controls and attach the incoming controls once. Compare one short drag with the original behavior. Which cameras moved?'
  },
  'roblox-studio': {
    label: 'Roblox Studio · Context actions',
    url: 'https://create.roblox.com/docs/reference/engine/classes/ContextActionService',
    anchors: ['BindAction', 'UnbindAction'],
    fact: 'ContextActionService can bind an action by name and remove that binding with UnbindAction.',
    trial: 'Log the action names in a local playtest. Open and close the cut twice, unbinding the skip action on exit. Check that one button press reaches only the player action.'
  },
  'ren-py': {
    label: 'Ren’Py · Keymap',
    url: 'https://www.renpy.org/doc/html/keymap.html',
    anchors: ['clear_keymap_cache', 'config.keymap', 'without restarting'],
    fact: 'After changing config.keymap, renpy.clear_keymap_cache() applies the new bindings without restarting.',
    trial: 'If the scene changes a binding, restore the original on exit. Compare the first choice after a runtime remap with a clean launch. Does refreshing the keymap cache remove the difference?'
  },
  'cocos-creator': {
    label: 'Cocos Creator 3.8 · Input',
    url: 'https://docs.cocos.com/creator/3.8/manual/en/engine/event/event-input.html',
    anchors: ['input.on', 'input.off', 'KEY_DOWN', 'onDestroy', 'this.onKeyDown'],
    fact: 'The input examples pair input.on with input.off for the same event, callback and target.',
    trial: 'Revisit the same cut three times. Count KEY_DOWN callbacks from one fresh press. Match each registration to its removal and repeat. Does the count stay at one?'
  },
  'monogame': {
    label: 'MonoGame · Key transitions',
    url: 'https://docs.monogame.net/articles/getting_to_know/howto/input/HowTo_DetectKeyPress.html',
    anchors: ['KeyboardState', 'oldState', 'newState'],
    fact: 'Comparing the current KeyboardState with the preceding one distinguishes a fresh press from a held key.',
    trial: 'Log both keyboard snapshots on the first Update after a film. Compare keeping the old state current during the cut with resetting it. Does a held key look new?'
  },
  'uefn': {
    label: 'UEFN · Input Trigger device',
    url: 'https://dev.epicgames.com/documentation/fortnite/using-input-trigger-devices-in-fortnite-creative',
    anchors: ['input trigger', 'round-trip time', 'server', 'response time'],
    fact: 'Input Trigger response time depends on the network round trip between client and server.',
    trial: 'Log the local button cue and the device event in a private session. Compare several presses. Is the action missing, late or duplicated? Test timing on the intended network.'
  },
  'o3de': {
    label: 'O3DE · Input events',
    url: 'https://docs.o3de.org/docs/user-guide/interactivity/input/using-player-input/',
    anchors: ['OnPressed', 'OnHeld', 'OnReleased'],
    fact: 'A Lua input handler can receive separate OnPressed, OnHeld and OnReleased calls.',
    trial: 'Log the action and phase while a cut ends. Compare consuming OnPressed with consuming OnHeld, then release and press again. Does the character act before the fresh press?'
  },
  'web-game': {
    label: 'Web game · Pointer lock',
    url: 'https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API',
    anchors: ['default unlock gesture', 'engagement gesture', 'requestPointerLock'],
    fact: 'Following a default unlock gesture, a new user gesture is required before requestPointerLock can succeed.',
    trial: 'Leave pointer lock with Escape. Compare an automatic request at the end of the film with an explicit Resume click. Log pointerlockchange and pointerlockerror. Can you aim on the next move?'
  },
  'rpg-maker': {
    label: 'RPG Maker MZ · Input',
    url: 'https://developer.rpgmakerweb.com/rpg-maker-mz/Input.js.html',
    anchors: ['Input.isTriggered', '_pressedTime', '_latestButton'],
    fact: 'Input.isTriggered checks the latest button when its press time is zero.',
    trial: 'In a test event log Input.isPressed and Input.isTriggered for OK. Hold it through a message, then release and press again. Does advancing the text also choose an option?'
  },
  'blender': {
    label: 'Blender 5.3 · Camera markers',
    url: 'https://docs.blender.org/manual/en/5.3/animation/markers.html',
    anchors: ['Bind Camera to Markers', 'active camera', 'active object'],
    fact: 'A marker bound to a camera changes the active camera on the timeline.',
    trial: 'In a copy, assign the incoming camera to a marker at the cut. Step from the last film frame to the first new pose. Check the active camera on both sides. Test player input separately in the receiving engine.'
  },
  'custom-engine': {
    label: 'Custom engine · Input ownership',
    trial: 'In a copy of the project, log input ownership on the last frame of the cut and the next two game frames. Is a held action reused? Repeat with a fresh press and compare the trace.'
  }
};

function guide(roleId) {
  if (['blender-build-specialist', 'blender-camera-and-shots-specialist'].includes(roleId)) return guides.blender;
  if (typeof roleId !== 'string' || !roleId.endsWith('-specialist')) return;
  const name = roleId.slice(0, -'-specialist'.length);
  if (name !== 'blender' && Object.hasOwn(guides, name)) return guides[name];
}

export function controlReference(roleId) {
  const card = guide(roleId);
  if (!card) return;
  return { ...controlExercise(roleId), source: card.source ?? card.url,
    host: card.anchors && new URL(card.url).hostname };
}

const compact = text => text.toLowerCase().replace(/\s+/gu, '');

export async function readControlReference(roleId, request = fetch) {
  const card = guide(roleId);
  if (!card?.anchors) throw new StudioError('Open the manual for this engine and select an excerpt yourself.');
  try {
    const response = await request(card.url, {
      method: 'GET', redirect: 'error', credentials: 'omit',
      headers: { 'User-Agent': 'GameBrain Studio', Accept: 'text/html,text/plain' },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok || response.redirected ||
        !/^(?:text\/(?:html|plain)|application\/xhtml\+xml)(?:;|$)/iu.test(response.headers.get('content-type') ?? '')) {
      await response.body?.cancel();
      throw new Error();
    }
    const chunks = [];
    for await (const part of limitedBody(response.body, 2 * 1024 * 1024, 'Input reference')) chunks.push(part);
    const page = compact(Buffer.concat(chunks).toString('utf8').replace(/<[^<>]{1,768}>/gu, ''));
    if (!card.anchors.every(term => page.includes(compact(term)))) throw new Error();
    return { label: card.label, source: card.source ?? card.url, fact: card.fact, checked: new Date().toISOString().slice(0, 10) };
  } catch {
    throw new StudioError('The input reference was unavailable or changed. Open the manual before adding a note.', 502);
  }
}

export function controlExercise(roleId) {
  const card = guide(roleId);
  if (!card) return;
  return {
    roleId: card === guides.blender ? 'cutaway-and-sequence-planner' : 'controls-designer',
    label: card.label, trial: card.trial
  };
}
