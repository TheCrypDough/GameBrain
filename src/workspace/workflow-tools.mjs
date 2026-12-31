import {rehearsal} from '../figure/performance-notes.mjs';
import {makeLink} from './output-page.mjs';
import {destinations} from './directory.mjs';
import {workflows} from './workflows.mjs';

export function workLinks(view,base,e,attachedOnly=false){
  const {project,capabilities,details:{entry:{plan,id}}}=view;
  const {key,jobs}=plan,single=key==='solo'||key==='edit-round';
  const stage=rehearsal(plan);
  const tool=destinations(project.media,capabilities.library,capabilities.bloodshot).find(item=>item.path===workflows.get(key)?.tool);
  const source=key==='printmark'?'&from='+id:key==='clue'?'/new?from='+id:['reframe','capturemove'].includes(key)?'?from='+id:['finishcel','multiplane','framecamera'].includes(key)?'?notes='+id:['cel','duet','miniature','systems','sprites','scroll','stealth','shooter','life','voxel','quest','npcreply','habitat','flyover','lookdev','designsheet','soundpost','creaturemotion','posecrew','facekey'].includes(key)?'?from='+id:'';
  return `${makeLink(view,base)}
      ${key==='combat'||stage==='creaturemotion'&&!tool?`<a class="ws-run" href="${base}/encounters?from=${id}">Encounter Studio →</a>`:''}
      ${key==='online'?`<a class="ws-run" href="${base}/parties/work/${id}">Set up party play →</a>`:''}
      ${stage==='acting'||['animate','wardrobe','drape','characters','model','portrait'].includes(key)||single&&!plan.teach&&!plan.need&&['animator','character-modeler','rigging-specialist','fashion-and-costume-designer'].includes(plan.jobs[0][0])?
        `<a class="ws-run" href="${base}/actors?from=${id}">${plan.castTake?'Try the audition':'Performance Studio'} →</a>`:''}
      <a class="ws-run" data-sheet-link href="${base}/workspace/${id}/sheet">Production sheet →</a>
      ${single&&!plan.teach&&!plan.need&&jobs[0][0]==='cel-animator'?`<a class="ws-run" href="${base}/cels?from=${id}">Open Cel Studio</a>`:''}
      ${single&&!plan.teach&&!plan.need?['finishcel','multiplane'].filter(job=>
        workflows.get(job).jobs.some(([id])=>id===jobs[0][0])).map(job=>`<a class="ws-run" href="${base}/${workflows.get(job).tool}?notes=${id}">Open ${job==='finishcel'?'Cel Studio':'Multiplane Studio'}</a>`).join(''):''}
      ${plan.levelTake?`<a class="ws-run" data-level-return href="${base}/levels?from=${id}">Return to your level →</a>`:
        tool&&(!attachedOnly||source)?`<a class="ws-run" href="${base}/${e(tool.path)}${key==='miniature'&&plan.motionTake?'/'+e(plan.motionTake):''}${source}">Open ${e(tool.name)}</a>`:''}`;
}
