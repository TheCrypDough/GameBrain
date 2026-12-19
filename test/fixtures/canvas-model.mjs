import { join } from 'node:path';
import { createLmStudioModel } from '../../src/lm-studio-model.mjs';
import { createOpenBotTextBackend } from '../../src/openbot-text-backend.mjs';

export const canvasModel = process.env.GAMEBRAIN_TEST_CANVAS_LM_STUDIO;

// Give each temporary project its own Codex working directory. These
// exercises use local inference and do not inspect a subscription account.
export function canvasBackend(directory) {
  return createOpenBotTextBackend({
    executable: process.env.GAMEBRAIN_TEST_CODEX_EXECUTABLE,
    scratchRoot: join(directory, 'canvas-writers'),
    backend: createLmStudioModel({ model: canvasModel, address: process.env.GAMEBRAIN_LM_STUDIO_ORIGIN })
  });
}
