import { checkManual } from './manual-check.mjs';
import { StudioError } from './studio-fields.mjs';
import { engineReference, findSpecialist } from './specialist-roster.mjs';

// These are starting points for a creator's investigation. Opening a team,
// choosing a destination or running a local study never fetches the links.
// The specialist picks a check. The owner or a qualified worker performs it.
const profiles = new Map([
  ['steam-release-specialist', {
    product: 'Steam', label: 'Steamworks SDK or client build', guide: 'Steam Input',
    docs: 'https://partner.steamgames.com/doc/features/steam_controller',
    anchors: ['Action Manifest Files', 'Action Set Layers', 'Legacy Mode Bindings'],
    fact: 'Steam Input has separate references for action sets and legacy bindings. Compare the active layout with the events your game receives.',
    checks: {
      input: 'Compare the same action with the intended Steam Input layout and the game’s native controls. Look for double input.',
      depot: 'Compare the installed files with the intended depot, branch and build. Check the actual launch target.',
      deck: 'Repeat a fresh launch and a wake from sleep on the named Steam Deck. Record the client and compatibility mode.'
    }
  }],
  ['android-release-specialist', {
    product: 'Android', label: 'Android version', guide: 'Android game controllers',
    docs: 'https://developer.android.com/games/sdk/game-controller',
    url: 'https://developer.android.com/games/sdk/game-controller?hl=en',
    anchors: ['Paddleboat', 'controller connections and disconnections', 'button style and layout'],
    fact: 'Paddleboat exposes connection changes and layout information. Compare those events with the layout the game shows.',
    checks: {
      package: 'Distinguish a locally installed APK from the splits a device received. Compare architecture and installed version.',
      resume: 'Background the app and return. Check whether touch, controller input and sound resume exactly once.',
      device: 'Repeat the same action on a physical device. Record the model, OS build and active graphics API.'
    }
  }],
  ['ios-release-specialist', {
    product: 'iOS', label: 'iOS or iPadOS version', guide: 'Apple Game Controller',
    docs: 'https://developer.apple.com/documentation/gamecontroller', url: 'https://developer.apple.com/documentation/gamecontroller.md',
    anchors: ['GCController', 'a real game controller', 'a virtual controller', 'snapshot'],
    fact: 'Apple’s GCController can describe a physical controller, a virtual one or a snapshot. Identify the source of the event.',
    checks: {
      input: 'Compare touch and controller input on the same iPhone or iPad. Reconnect the controller after a pause.',
      launch: 'Record the bundle build and install route. Try a cold launch on the named device outside the debugger.',
      interruption: 'Interrupt playback and resume. Check the audio route, playhead and first accepted touch.'
    }
  }],
  ['browser-release-specialist', {
    product: 'Browser', label: 'Browser name and version', guide: 'Gamepad API',
    docs: 'https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API',
    anchors: ['gamepadconnected', 'focused page', 'moves an axis'],
    fact: 'A connected gamepad may be reported to a focused page only after the first input. Test a button and an axis.',
    checks: {
      activation: 'Use a fresh tab. Compare the first user gesture, first audible cue and first gameplay action.',
      input: 'Connect a controller before and after loading. Change tabs and return. Check for a stuck action.',
      hosting: 'Use the intended host and a clean cache. Inspect failed asset requests, path case and response types.'
    }
  }],
  ['linux-release-specialist', {
    product: 'Linux', label: 'Distribution and version', guide: 'XDG base directories',
    docs: 'https://specifications.freedesktop.org/basedir/latest/',
    anchors: ['XDG_STATE_HOME', '.local/state', 'user-specific state files'],
    fact: 'The XDG specification defaults user state to $HOME/.local/state when XDG_STATE_HOME is absent or empty. Check the actual launch environment.',
    checks: {
      session: 'Record the distribution, compositor and window mode. Compare focus after switching windows on the target desktop.',
      state: 'Save under a fresh XDG state path. Reopen and check the saved record and its attachment after relocation.',
      native: 'Reproduce on the intended hardware. Record the graphics driver, audio route and input device separately from WSL results.'
    }
  }],
  ['xbox-release-specialist', {
    product: 'Xbox', label: 'Public build identifier', guide: 'Microsoft GameInput',
    docs: 'https://learn.microsoft.com/en-us/gaming/gdk/docs/features/common/input/overviews/input-overview?view=gdk-2610',
    anchors: ['GameInput', 'keyboards, mice, gamepads', 'unified input model'],
    fact: 'GameInput covers multiple kinds of input. Record the device behind each event before blaming a controller.',
    checks: {
      identity: 'Check which local profile owns the controller, save and resumed session after a user change.',
      reconnect: 'Disconnect one controller while two people play. Confirm which player receives the first action after reconnect.',
      hardware: 'Separate a PC controller result from an authorized run on the target Xbox. Keep restricted reports in the approved system.'
    }
  }],
  ['windows-release-specialist', {
    product: 'Windows', label: 'Windows version and build', guide: 'Windows XInput',
    docs: 'https://learn.microsoft.com/en-us/windows/win32/xinput/getting-started-with-xinput',
    anchors: ['XInputGetState', 'dwUserIndex', 'four controllers'],
    fact: 'XInput identifies a controller by user index. Check which index the game reads after a disconnect.',
    checks: {
      runtime: 'Compare dependencies and architecture against a clean Windows machine without editor tools installed.',
      controls: 'Reconnect the controller after changing focus. Compare the detected slot and the first press with the original run.',
      saves: 'Launch the installed build as the intended user. Check save and reload outside the installation directory.'
    }
  }],
  ['macos-release-specialist', {
    product: 'macOS', label: 'macOS version and build', guide: 'Apple software distribution',
    docs: 'https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution', url: 'https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution.md',
    anchors: ['notary service', 'ticket', 'Gatekeeper'],
    fact: 'A notarization ticket can be attached to a Mac app or retrieved online. Record the conditions of the first launch.',
    checks: {
      bundle: 'Compare the packaged resource paths with the app bundle. Launch from outside the project directory.',
      architecture: 'Record the processor and whether the process runs natively. Reproduce with the intended build architecture.',
      launch: 'Try an ordinary first launch of the distributed build on a clean Mac. Record any system warning without bypassing it.'
    }
  }],
  ['playstation-release-specialist', {
    product: 'PlayStation', label: 'Public build identifier', guide: 'DualSense pairing',
    docs: 'https://www.playstation.com/en-us/support/hardware/dualsense-controller-support/',
    anchors: ['PS5', 'pair a controller', 'USB cable'],
    fact: 'Sony describes pairing a controller to a PS5 with a USB cable. Check pairing separately from which player owns the next input.',
    checks: {
      profile: 'Track which local user owns the active controller and the save before and after a user switch.',
      resume: 'Suspend at the same transition twice. Check the first frame, sound and accepted input on return.',
      access: 'Identify what can be reproduced in the editor. Reserve console validation for authorized hardware and private channels.'
    }
  }],
  ['nintendo-switch-release-specialist', {
    product: 'Nintendo Switch', label: 'Public build identifier', guide: 'Nintendo development process',
    docs: 'https://developer.nintendo.com/the-process',
    anchors: ['publishing agreement', 'submit your game for review', 'Nintendo'],
    fact: 'Nintendo describes a publishing agreement and a separate review step. Local play alone cannot establish approval.',
    checks: {
      display: 'On supported hardware, compare the same text and controls in handheld and docked modes.',
      players: 'Change the controller arrangement. Check local player order, visible prompts and the next input.',
      suspend: 'On authorized hardware, suspend during a transition. Check the first image, audio cue and accepted action on return.'
    }
  }],
  ['film-delivery-specialist', {
    product: 'Film delivery', label: 'Export preset and version', guide: 'YouTube encoding guidance',
    docs: 'https://support.google.com/youtube/answer/1722171?hl=en',
    anchors: ['Frame rate', 'encoded and uploaded', 'same frame rate'],
    fact: 'YouTube recommends keeping the recording frame rate through encoding and upload. Compare source and export timestamps.',
    checks: {
      sync: 'Compare the first and last visible sync cues in the master and delivered file at the intended playback rate.',
      picture: 'Compare framing, levels and motion on the target display against the master. Record the file and playback settings.',
      access: 'Watch with captions and then listen without picture. Check readability, cue timing and dialogue on the target player.'
    }
  }]
]);

export const deliveryReference = role => profiles.get(role?.id);
export const researchReference = role => engineReference(role) ?? deliveryReference(role);
export const filmDeliveryStudy = study => (study.delivery ?? study.roleId) === 'film-delivery-specialist';
export const deliveryRoles = [...profiles.keys()].map(findSpecialist);

export async function readDeliveryReference(roleId,request=fetch) {
  const profile=profiles.get(roleId);
  if (!profile) throw new StudioError('Choose one delivery specialist.');
  const {guide:label,docs:source,anchors,fact}=profile;
  return checkManual({label,source,url:profile.url ?? source,anchors,fact},request,{markdown:true});
}

export function deliveryAssessment(db, projectId, missionId, study) {
  const roleId = study.delivery ?? study.roleId;
  const profile = profiles.get(roleId);
  if (!profile) return;
  const rows = db.prepare(`SELECT j.id, j.answer, j.result ->> '$.deliveryFocus' AS focus
    FROM mission m JOIN mission_task t ON t.mission_id = m.id JOIN mission_run r ON r.task_id = t.id
    JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id AND j.status = 'completed' AND j.answer = r.answer
    WHERE m.project_id = ? AND m.id = ? AND r.state = 'completed' AND j.provider = 'ollama'
      AND t.input ->> '$.specialistWork.roleId' = ?
      AND t.input ->> '$.specialistWork.engineStudy.stage' = ?`).all(projectId, missionId, roleId, study.delivery ? 'delivery' : 'engine');
  const key = rows[0]?.focus;
  if (rows.length !== 1 || !Object.hasOwn(profile.checks, key) ||
      study.deliveryCheck && key !== study.deliveryCheck ||
      !rows[0].answer?.split('\n').includes(deliveryLine(profile, key))) {
    throw new StudioError('Reopen the specialist’s delivery check before continuing.', 409);
  }
  return { id: rows[0].id, key, roleId, check: profile.checks[key] };
}

export const deliveryLine = (profile, key) => 'Proposed check · ' + profile.product + ' · ' + profile.checks[key];
