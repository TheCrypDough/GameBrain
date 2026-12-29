import {projectWriter} from './writer.mjs';
import {studyReview} from '../workspace/study-client.mjs';
import {offerSettings} from '../workspace/guide-settings.mjs';
import {editMotion} from './editor.mjs';

const root=document.querySelector('[data-exposure]');
if(root)editMotion(root,{review:studyReview,keepTake:projectWriter(root),guide:offerSettings});
