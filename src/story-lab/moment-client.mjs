import {mountDesk} from './moment-desk.mjs';
mountDesk(()=>import('../rooms/story-stage.mjs').then(module=>module.stageWalk));
