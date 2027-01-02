import {changePicture,separateVariation,variationSummary} from './variation.mjs';
import {StudioError} from '../studio-fields.mjs';
import {stageSetup} from '../figure/pitch.mjs';
import {drawnSetup} from '../cels/pitch.mjs';
import {places} from '../cels/places.mjs';
import {actions,palettes} from '../cels/study.mjs';
import {starterSubject} from './variation.mjs';
import {challenge} from '../rule-lab/starter.mjs';
import {levelKind} from '../levels/kinds.mjs';
import {challengeSetup} from '../rule-lab/pitch.mjs';
import {challenges} from '../rule-lab/starter.mjs';
import {levelSetup} from '../levels/pitch.mjs';
import {worldDirection,landscapeLead} from '../landscape/pitch.mjs';
import {preferredLevel} from '../workspace/opening-crew.mjs';
import {drivingPitch,positivePitch} from '../workspace/screen.mjs';
import {setupDirection,playKinds,formats} from './plan.mjs';


const play={
  quest:'RPG quest',scroll:'Platformer',voxel:'Voxel island',
  life:'Life sim',stealth:'Stealth level',shooter:'First-person course'
};

// Extract only named choices. The plan, free text and notes never enter a
// scene, a drawing, a level, an invitation or a release.
// A selection belongs to one immutable output. Keep textarea offsets in
// private links, never a sentence, scene title, note or manuscript.
function selection(saved,part){
  const range=/^(0|[1-9]\d{0,3})\.([1-9]\d{0,3})$/u.exec(part);
  const text=saved.vision.replace(/\r\n?/gu,'\n');
  const slice=range&&Number(range[2])<=text.length&&text.slice(Number(range[1]),Number(range[2]));
  if(!slice||!slice.trim()||!slice.isWellFormed())throw new StudioError('Select a passage in the saved plan.');
  return slice;
}

function setupText(saved,row,part){
  const text=part===undefined?setupDirection(saved,row):selection(saved,part);
  const defaults={stopmotion:'stop motion',feature:'3D animation',animation:'cartoon'};
  return text+(defaults[row.kind]?'. '+defaults[row.kind]:'');
}

// A piece title can name a place without describing the scene. Only
// use it as a landscape prompt when there is no more specific direction.
function landscapeText(saved,row,part,text){
  const direction=part===undefined?setupDirection(saved,{...row,name:formats[row.kind]}):text;
  return direction||text;
}
function landscapeSetup(saved,row,part,text){
  return worldDirection(landscapeText(saved,row,part,text));
}

export function fromPiece(store,target,key,editor,genre){
  if(typeof key!=='string')throw new StudioError('Choose a piece in this plan.');
  const [source,variant]=separateVariation(key);
  key=source;
  const split=key.indexOf('.');
  const {saved,selected,link}=store.production.startingPiece(target,split<0?key:key.slice(0,split));
  const part=split<0?undefined:key.slice(split+1);
  const brief=setupText(saved,selected,part);
  const back={link,version:selected.version,piece:selected.id};
  // The piece and named option are the only inputs. Rebuild in the
  // destination project, even if the link came from a shared plan.
  if(variant){
    const kind={stage:'scene',cels:'drawing',landscape:'landscape',rules:'rules',levels:'level'}[editor];
    const original=preparedChoices(saved,selected,part).find(c=>c.preview.kind===kind&&c.preview.genre===genre);
    if(!original)throw new StudioError('Choose a variation for this piece.');
    const view=changePicture(original.preview,variant);
    if(kind==='rules')return {...challenge(genre,view.game.settings),back};
    if(kind==='level'){
      const level=levelKind(genre);
      const data=level.readLevel(view.data);
      const labels=Object.entries(level.options).filter(([k])=>original.preview.data[k]!==data[k]||data[k]!==level.initial[k])
        .map(([k,[label]])=>label+' · '+data[k]);
      return {data,genre,labels,back};
    }
    const summary=variationSummary(view);
    if(kind==='scene')return {a:view.a,b:view.b,plan:view.plan,labels:[summary],back};
    if(kind==='drawing')return {...view.study,back};
    if(kind==='landscape')return {land:view.land,surface:view.surface,travel:view.travel,drive:view.drive,summary,back};
    throw new StudioError('Choose a variation for this editor.');
  }
  if(editor==='landscape')return {...landscapeSetup(saved,selected,part,brief),
    ...(playKinds.includes(selected.kind)&&drivingPitch(brief)&&{drive:true}),back};
  if(editor==='stage')return {...stageSetup(brief),back};
  if(editor==='cels')return {...drawnSetup(brief),back};
  if(editor==='rules'&&playKinds.includes(selected.kind)&&Object.hasOwn(challenges,genre))
    return {...challengeSetup(genre,brief),back};
  if(editor==='levels'&&playKinds.includes(selected.kind)&&Object.hasOwn(play,genre))return {...levelSetup(genre,brief),back};
  throw new StudioError('Choose an editor and starter from this piece.');
}

function sceneSummary({plan,labels}){
  const count=plan.shots.length;
  const seconds=plan.shots.reduce((frames,s)=>frames+s.frames,0)/24;
  return [...labels,count+(count===1?' shot':' shots'),+seconds.toFixed(2)+'s',
    ...(plan.format==='tall'?['Vertical']:[])].join(' · ');
}
function celSummary({kind,theme,size,scenery,step,place}){
  return [actions[kind],palettes[theme][0],size,24/step+' poses/s',...(!scenery?['No backdrop']:place?[places[place]]:[])].join(' · ');
}

export function pieceChoices(saved,row,part){
  return preparedChoices(saved,row,part).map(({preview,...option})=>option);
}

// Reuse these exact settings for the first picture and the editor behind it.
export function preparedChoices(saved,row,part,classic=false){
  const text=setupText(saved,row,part);
  const token=part===undefined?row.id:row.id+'.'+part;
  const primary=preferredLevel(text)??(part===undefined?undefined:preferredLevel(setupText(saved,row)));
  const playable=playKinds.includes(row.kind)&&row.kind!=='interactive';
  const interactive=playKinds.includes(row.kind);
  const suffix='?piece='+token;
  const game=genre=>{
    const preview=levelSetup(genre,text);
    const summary=preview.labels.map(label=>{
      const [name,value,measure]=label.split(' · ');
      return measure?name+' '+measure+' '+value:name+' '+value;
    });
    return {preview:{kind:'level',genre,data:preview.data},label:play[genre],path:'/levels'+suffix+'&genre='+genre,summary:summary.join(' · ')||'Starter layout · adjust any setting'};
  };
  const stage=stageSetup(text),study=drawnSetup(text,classic);
  const scene={label:'Film stage',path:'/film-stage?startPiece='+token,summary:sceneSummary(stage),
    preview:{kind:'scene',plan:stage.plan,a:stage.a,b:stage.b}};
  const drawing={label:'Cel Studio',path:'/cels'+suffix,summary:celSummary(study),preview:{kind:'drawing',study}};
  const screens=row.kind==='animation'?[drawing,scene]:[scene,drawing];
  const choices=playable?[]:[...screens];
  if(interactive){
    const lead=Object.hasOwn(play,primary)?primary:['game','ar','vr'].includes(row.kind)?'scroll':'quest';
    choices.push(game(lead),...Object.keys(play).filter(k=>k!==lead).map(game));
  }
  if(playable)choices.push(...screens);
  const {land,surface,travel,summary}=landscapeSetup(saved,row,part,text);
  const drive=interactive&&drivingPitch(text);
  const landscape={label:drive?'3D time trial':'Playable landscape',path:'/landscape'+suffix,
    preview:{kind:'landscape',land,surface,travel,...(drive&&{drive:true})},
    summary:summary+(drive?' · 4 s opening · Hovercraft · 8 gates':' · Two shots · 4 s')};
  const scenic=['film','ad','trailer','short','series'].includes(row.kind)&&landscapeLead(landscapeText(saved,row,part,text));
  // A staged choice already has a place for the audience to step into.
  const staged=row.kind==='interactive'&&(stage.plan.dressing?.length||/\b(?:rooftops?|courtyards?|interiors?|soundstages?|studios?|rooms?|actors?|performers?|characters?|close[- ]?ups?)\b/iu.test(positivePitch(text)));
  if(!drive&&(row.kind==='interactive'&&!staged||scenic))choices.unshift(landscape);
  else if(!drive)choices.push(landscape);
  if(interactive){
    for(const genre of Object.keys(challenges)){
      const {label,summary,game}=challengeSetup(genre,text);
      const option={label,summary,path:'/workspace/challenge'+suffix+'&genre='+genre,preview:{kind:'rules',genre,game}};
      if(playable&&primary===genre)choices.unshift(option);
      else choices.push(option);
    }
  }
  if(drive)choices.unshift(landscape);
  return choices;
}

export function piecePreview({selected:row,saved,active,work,latest,base},e){
  const [pick,...others]=preparedChoices(saved,row);
  const target='/studio/projects/'+active.id;
  const extra=row.kind==='book'||row.kind==='other';
  const scope={
    mmo:'Try one local mechanic. Use a game project to try multiplayer in Shared world.',
    ar:'This is a flat-screen prototype. Check tracking on the target device.',
    vr:'This is a flat-screen prototype. Check reach and comfort in the headset.',
    interactive:'Choose Watch, then play to move from the camera to player control. Add a branching choice in Playable film or Story lab.',
    book:'Optional visual rehearsal. Your manuscript stays separate.',
    stopmotion:'Try timing with digital stand-ins. Use Light table for physical frames.'
  }[row.kind];
  const go=(option,main)=>`<a href="${e(target+option.path)}" class="${main?'action':'pp-other-setup'}">
    ${main?'Open ':''}${option.label} ↗</a>`;
  const team=option=>latest&&!extra?`<a data-piece-team href="${base}/${saved.id}/${row.id}?starter=${starterSubject(saved.id,row.id,option)}">Try with the team</a>`:'';
  const setup=`<section class="pp-first" data-piece-preview aria-label="Start with this piece">
    <div class="pp-between">
      <strong>${extra?'Visual rehearsal':'Try an editable first pass'}</strong>
      ${go(pick,true)}${team(pick)}
    </div>
    <p>${e(pick.summary)}</p>
    ${scope?`<small>${scope}</small>`:''}
    <details><summary>Other starting points</summary>
      ${others.map(o=>`<div>${go(o,false)}${team(o)}<small>${e(o.summary)}</small></div>`).join('')}
    </details>
    <small>Only settings carry over${row.project?' to the linked project':''}. Nothing is saved until you choose Save.</small>
  </section>`;
  if(!work?.rows.length)return setup;
  return `<details class="pp-restart"><summary>Start another version from plan v${row.version}</summary>${setup}</details>`;
}
