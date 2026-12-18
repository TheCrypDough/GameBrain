import { StudioError } from './studio-fields.mjs';

// One exercise per documented delivery check. The agent chooses the
// comparison order. It cannot invent a project setting or a command.
const checks = {
  'Steam': {
    input: {
      step: 'Use a copy of the controller layout. Compare one native action with that action mapped through Steam Input.',
      watch: 'Count turns per press. Watch for a second keyboard event from the same press.',
      regression: 'Try an unrelated button and a keyboard-only turn.'
    },
    depot: {
      step: 'Compare the executable and data files in the intended depot with a separate test installation of the same branch.',
      watch: 'Record the first missing file or unexpected build number.',
      regression: 'Check a second scene that loads a different asset.'
    },
    deck: {
      step: 'From the same checkpoint on a Steam Deck, compare a fresh start with wake from sleep.',
      watch: 'Record the first frame, audible cue and response to one press.',
      regression: 'Repeat without sleeping and check that the checkpoint still loads.'
    }
  },
  'Android': {
    package: {
      step: 'Compare two test installations of the same build on matching test devices. Change only the packaging route.',
      watch: 'Record whether the same asset and native library load in each.',
      regression: 'Open a second scene that uses a different asset pack.'
    },
    resume: {
      step: 'Play up to the same cue twice. Background the test app on one pass, then resume it.',
      watch: 'Check for a lost touch, doubled sound or a jump in playback time.',
      regression: 'Repeat one tap during uninterrupted playback.'
    },
    device: {
      step: 'Repeat one input on an emulator and on the intended Android device with the same build.',
      watch: 'Record the active input source and number of accepted actions.',
      regression: 'Try a second control on the physical device.'
    }
  },
  'iOS': {
    input: {
      step: 'On the same test device, perform one action by touch and then with the paired controller.',
      watch: 'Count accepted actions after reconnecting the controller.',
      regression: 'Return to touch and try a different control.'
    },
    launch: {
      step: 'Compare launching the test build from the home screen with launching it from the development environment.',
      watch: 'Record the first frame, missing resource or launch message.',
      regression: 'Open an existing test save from the home screen.'
    },
    interruption: {
      step: 'Pause at an audible cue. Compare ordinary resume with returning after a system interruption.',
      watch: 'Record the audio route and whether the next frame and cue agree.',
      regression: 'Repeat without an interruption using the same audio output.'
    }
  },
  'Browser': {
    activation: {
      step: 'Open two fresh tabs. Begin with a tap in one and a key in the other.',
      watch: 'Check the order of the first audible cue and the first accepted move.',
      regression: 'Repeat a normal second move in each tab.'
    },
    input: {
      step: 'Compare connecting the controller before the page loads with connecting it after the page has focus.',
      watch: 'Count the first action and check that it ends when the button is released.',
      regression: 'Switch tabs and repeat with the keyboard.'
    },
    hosting: {
      step: 'Compare the intended host with a local preview of the same files in fresh test profiles.',
      watch: 'Record the first missing request, mismatched path case or wrong file type.',
      regression: 'Load a second scene directly and then from its menu.'
    }
  },
  'Linux': {
    session: {
      step: 'Repeat one input in the same session before and after switching applications.',
      watch: 'Record the window mode, focus and how many actions follow a single key.',
      regression: 'Test the pause menu after returning to the window.'
    },
    state: {
      step: 'Use a disposable profile with its own XDG state directory. Save a test record and an attachment, then restart.',
      watch: 'Open both items again and compare their contents with the originals.',
      regression: 'Check that an unrelated record in the same test profile still opens.'
    },
    native: {
      step: 'Run the same test build on the target Linux machine and the development host.',
      watch: 'Record graphics, audio and input differences. Mark virtualized runs separately.',
      regression: 'Repeat on the native desktop with a second input method.'
    }
  },
  'Xbox': {
    identity: {
      step: 'On authorized hardware, compare the same action before and after changing the active test profile.',
      watch: 'Check which profile and local player receive the next action.',
      regression: 'Switch back and verify the first profile’s test save.'
    },
    reconnect: {
      step: 'With two local players on authorized hardware, disconnect and reconnect only the first controller.',
      watch: 'Record the owner of each action after reconnecting.',
      regression: 'Check the second controller during the interruption.'
    },
    hardware: {
      step: 'Separate the PC test from the authorized console run. Reproduce one action with the same controller.',
      watch: 'Mark the exact device on each observation. Leave console results open without hardware.',
      regression: 'Test another known control on each available device.'
    }
  },
  'Windows': {
    runtime: {
      step: 'Compare the packaged game on the development PC and a clean Windows test installation of the intended architecture.',
      watch: 'Record the first missing dependency or difference in startup.',
      regression: 'Load another scene without relying on editor files.'
    },
    controls: {
      step: 'Reconnect one controller on the same Windows installation and repeat a single action after focus returns.',
      watch: 'Check the active player, controller slot and number of accepted presses.',
      regression: 'Try keyboard input with the controller idle.'
    },
    saves: {
      step: 'Use a separate test user to save a short checkpoint in the installed build. Restart normally.',
      watch: 'Record whether the checkpoint and preferences both return.',
      regression: 'Open a second test save without changing the first.'
    }
  },
  'macOS': {
    bundle: {
      step: 'Compare the packaged app from a clean test location with a launch alongside the development files.',
      watch: 'Check for the first missing resource and whether paths still point into the project.',
      regression: 'Load a second resource from the bundle.'
    },
    architecture: {
      step: 'Run the same release on the supported test architectures and note whether translation is active.',
      watch: 'Record which process starts and where loading diverges.',
      regression: 'Replay the same known scene on each available configuration.'
    },
    launch: {
      step: 'Open the distributed test build normally on a clean Mac and compare with a later launch.',
      watch: 'Record any first-launch message. Stop at a system warning and keep protections in place.',
      regression: 'If permitted, open an existing test project after a normal restart.'
    }
  },
  'PlayStation': {
    profile: {
      step: 'On authorized hardware, change the active local test user between two runs of the same action.',
      watch: 'Check which controller and save belong to each test user.',
      regression: 'Switch back and load a known test checkpoint.'
    },
    resume: {
      step: 'On authorized hardware, suspend at one transition. Compare with a pass that stays active.',
      watch: 'Record the first image, audible cue and accepted input after the transition.',
      regression: 'Repeat a different transition without suspending.'
    },
    access: {
      step: 'Repeat one symptom in the editor and keep a separate entry for authorized hardware.',
      watch: 'Leave the console question open if only the editor was tested.',
      regression: 'Check a working input through the same available route.'
    }
  },
  'Nintendo Switch': {
    display: {
      step: 'On supported hardware, show the same menu in handheld and docked modes.',
      watch: 'Compare the smallest label and the visibility of the selected action.',
      regression: 'Open a second screen with a longer label.'
    },
    players: {
      step: 'On supported hardware, change the controller arrangement between two local sessions.',
      watch: 'Record the input prompts and which player moves first.',
      regression: 'Return to the first arrangement and test player two.'
    },
    suspend: {
      step: 'On authorized hardware, suspend on a transition and compare with uninterrupted play.',
      watch: 'Check for skipped frames, repeated audio or a lost first action on resume.',
      regression: 'Repeat with a different transition and the same controller.'
    }
  },
  'Film delivery': {
    sync: {
      step: 'Keep the master untouched. Export a short test copy at the source frame rate and compare it with the earlier export.',
      watch: 'Mark a shared cue near each end. Compare the offset at both points in frames or milliseconds.',
      regression: 'Play the middle cue and a dialogue line on the same player.'
    },
    picture: {
      step: 'Play the master and a test export on the same display with the same framing.',
      watch: 'Compare the image edges, one shadow detail and a moving subject.',
      regression: 'Check a bright shot and the legibility of a title.'
    },
    access: {
      step: 'Watch the same test export with captions, then listen to the same passage without the picture.',
      watch: 'Record missed words, obscured action and any mismatch between text and voice.',
      regression: 'Check an overlapping line and a non-speech cue.'
    }
  }
};

export const deliveryOrders = {
  once: 'Start with the unchanged version, then change one condition on your test copy.',
  reverse: 'Repeat in reverse order to test whether the first run changes the second.',
  fresh: 'Use a fresh start for each comparison to rule out state left by a previous run.'
};

export function deliveryInstructions(test, order) {
  if (!Object.hasOwn(deliveryOrders, order)) throw new StudioError('Choose an available comparison order.', 409);
  return [
    'Proposed experiment · Not run',
    'Before testing · Record the current settings. Keep the original and work on a separate copy.',
    'Try · ' + test.step,
    'Order · ' + deliveryOrders[order],
    'Watch for · ' + test.watch,
    'Undo · Reopen the unchanged copy and restore the exact settings you recorded before the test.',
    'Regression check · ' + test.regression
  ].join('\n');
}

export function deliveryExercise(product, key) {
  if (!Object.hasOwn(checks, product) || !Object.hasOwn(checks[product], key)) {
    throw new StudioError('Choose an available delivery check.', 409);
  }
  return checks[product][key];
}
