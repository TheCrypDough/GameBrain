import {mountDesk} from './moment-desk.mjs';
import {scenePanel} from '../manuscript/crew-client.mjs';
mountDesk(()=>import('../rooms/story-stage.mjs').then(module=>module.stageWalk),scenePanel);
