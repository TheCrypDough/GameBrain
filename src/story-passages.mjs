import { createHash } from 'node:crypto';
import { isStoryBuild, readStory, validateStory } from './story-game.mjs';
import { advanceButton } from './story-playtest.mjs';
import { StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';

const invalid=()=>new StudioError('Open a saved choice game and choose a scene, consequence or ending.',409);
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const normalizedScene=text=>text.trim().replace(/\r\n?/gu,'\n');

// Only the actual source field can lead back into an editable game. The player
// action is optional context, never a field a writer can replace.
export function passageInfo(name) {
  if (name==='objective') return {label:'Objective',field:name,limit:180};
  if (name==='ending') return {label:'Ending',field:name,limit:240};
  const match=typeof name==='string' && /^(scene|setback)([0-5])$/u.exec(name);
  if (!match) throw invalid();
  const [,field,n]=match,index=Number(n);
  const scene=field==='scene';
  return {label:'Decision '+(index+1)+' · '+(scene?'Scene and clue':'Consequence'),index,field,limit:scene?280:220};
}

export function passage(story,name) {
  const {index,field,label,limit}=passageInfo(name);
  const source=index===undefined?story:story.turns[index];
  if (!source?.[field]) throw invalid();
  const action=field==='setback'?source.mistake:index>0?story.turns[index-1].advance:
    field==='ending'?story.turns.at(-1).advance:null;
  return {name,label,limit,action,picture:normalizedScene(source[field])};
}

export function editPassage(story,name,text) {
  const {index,field}=passageInfo(name);
  const copy=structuredClone(story);
  if (index===undefined) copy[field]=text;
  else {
    const turn=copy.turns[index];
    const before=advanceButton(turn,index);
    turn[field]=text;
    if (field==='scene' && advanceButton(turn,index)!==before) turn.advanceButton=before;
  }
  return validateStory(copy);
}

export async function openPassage(store,webBuilds,projectId,model,field) {
  const {medium,place}=model;
  if (!webBuilds || medium!=='play' || place.kind!=='revision') throw invalid();
  const [,id]=place.key.split('/');
  const {build}=store.revisionWebBuild(projectId,id);
  const story=await readStory(webBuilds,build);
  const selected=passage(story,field);
  const manifest=webBuildFingerprint(build);
  return {...model,passage:selected,picture:selected.picture,manifest,token:hash([model.token,selected,manifest])};
}

export function gameSource(model,scene,include) {
  if (include!==undefined && (include!=='yes'||!model.passage?.action)) throw invalid();
  if (!model.passage) return {};
  const {picture,name,action}=model.passage;
  if (scene!==picture) throw new StudioError('Check the saved game text. For a different draft, use the story bible.',409);
  return {game:{field:name,manifest:model.manifest,...(include?{action}:{})}};
}

export function verifyGameSource(db,projectId,check) {
  if (check.game===undefined) return {};
  const {medium,place,game}=check;
  if (!game || medium!=='play'||place.kind!=='revision') throw invalid();
  const {field,manifest,action}=game;
  const {limit}=passageInfo(field);
  const saved=db.prepare(`SELECT w.build FROM revision_web_build w JOIN revision r ON r.id=w.revision_id
    WHERE r.project_id=? AND r.id=?`).get(projectId,place.key.split('/')[1]);
  const build=saved && JSON.parse(saved.build);
  if (!build || !isStoryBuild(build) || webBuildFingerprint(build)!==manifest || check.scene.length>limit ||
      (action!==undefined && (typeof action!=='string'||!action.trim()||action.length>70))) throw invalid();
  return {game:{field,manifest,...(action?{action}:{})}};
}
