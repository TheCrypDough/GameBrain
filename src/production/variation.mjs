import {createHash} from 'node:crypto';
import {levelVariations,ruleVariations,compatiblePlay} from './play-variations.mjs';
import {isDeepStrictEqual} from 'node:util';
import {StudioError} from '../studio-fields.mjs';
import {lights,sets} from '../figure/stage.mjs';
import {stageStyles,stageProfile} from '../figure/stage-style.mjs';
import {places} from '../cels/places.mjs';
import {palettes,actions} from '../cels/study.mjs';
import {surfaces} from '../landscape/surfaces.mjs';
import {landFields} from '../landscape/plan.mjs';

export const starterName=({preview})=>preview.genre??preview.kind;
export function starterSubject(plan,piece,choice,menu=variations(choice.preview)){
  // Identify a specific teaching menu without putting text or coordinates
  // in the URL. Never retarget a recommendation after a template update.
  const digest=createHash('sha256').update(JSON.stringify([choice.preview,menu])).digest('hex').slice(0,32);
  return ['starter',plan,piece,starterName(choice),digest].join('.');
}

// Every variation starts with the same immutable starter. The browser
// gets a small patch to try. A file or editor uses the Studio's own menu.
export function variations(picture){
  if(picture.kind==='level')return levelVariations(picture);
  if(picture.kind==='rules')return ruleVariations(picture);
  const rows=[];
  function group(part,field,name,options,check,make=value=>value,current=picture[part][field]){
    for(const [id,label] of Object.entries(options)){
      const value=make(id);
      if(isDeepStrictEqual(value,current))continue;
      const before=field==='style'?(current?.mix?stageStyles[current.source]:'Standard'):options[current];
      rows.push({key:field+'-'+id,group:name,title:label,check,part,patch:{[field]:value},
        field,proposal:name+' · '+before+' → '+label});
    }
  }
  if(picture.kind==='scene'){
    if(picture.plan.set!=='key'){
      group('plan','style','Art direction',stageStyles,'Hold on one expression. Can you read it as clearly in this style?',id=>{
        const style=stageProfile(id);
        // Preserve the actor's timing when trying a new finish.
        style.step=picture.plan.style?.step??1;
        return style;
      });
    }
    group('plan','light','Lighting',lights,'Watch the face in shadow. Can you still see when the performer turns?');
    group('plan','format','Framing',{tall:'Vertical · 9:16',wide:'Widescreen · 16:9'},
      'Follow the edges of the frame. At the cut, is either person or prop missing?');
  }else if(picture.kind==='drawing'){
    group('study','theme','Palette',Object.fromEntries(Object.entries(palettes).map(([k,[name]])=>[k,name])),
      'Check the hands against the background. Where does the gesture disappear?');
    group('study','step','Timing',{1:'24 poses/s',2:'12 poses/s',3:'8 poses/s',4:'6 poses/s'},
      'Play the action. At which speed do you see both the anticipation and the result?',Number);
    group('study','kind','Performance',actions,'Watch the first pose. Can you guess what the character will do?');
    if(picture.study.place)group('study','place','Backdrop',places,'Keep the action fixed. Which setting makes its purpose clearest?');
  }else if(picture.kind==='landscape'){
    group('land','weather','Weather',landFields.weather[1],'Pick a landmark. When does it first come into view?');
    group('land','light','Light',landFields.light[1],'Can you still follow the route where the shadows cross it?');
    group('land','wind','Wind',landFields.wind[1],'Watch the trees and water. Does the strength suit the scene?');
  }
  return rows;
}


// A creator can compare up to three settings from the same original.
// A rule starter carries a whole settings object in each individual
// patch, so merge only the field the rule actually changes.
export function combineSettings(picture,keys,menu=variations(picture)){
  if(keys.length<2||keys.length>3)return;
  const picks=keys.map(key=>menu.find(row=>row.key===key));
  if(picks.includes(undefined)||new Set(picks.map(row=>row.field)).size!==keys.length)return;
  const {part}=picks[0];
  if(picks.some(pick=>pick.part!==part))return;
  const fields=Object.fromEntries(picks.map(({field,patch})=>[field,
    part==='game'?patch.settings[field]:patch[field]]));
  const patch=part==='game'?{settings:{...picture.game.settings,...fields}}:fields;
  const revised={...picture,[part]:{...picture[part],...patch}};
  if(!compatiblePlay(revised))return;
  const title=picks.map(p=>p.group.split(' · ')[0]).join(' + ');
  const summary=picture.genre?picks.map(p=>p.summary).join(' / '):variationSummary(revised);
  return {key:keys.join('.'),part,patch,group:'Team combinations',title,summary,
    check:'Compare with the original. Then try each change alone to see what makes the difference.'};
}

export function teamCombinations(picture,suggestions){
  const keys=[...new Set(suggestions.flatMap(r=>r.key?[r.key]:[]))];
  if(keys.length<2||keys.length>3)return [];
  const menu=variations(picture);
  const sets=keys.length===2?[keys]:[keys,...keys.map((_,i)=>keys.filter((k,n)=>n!==i))];
  return sets.map(group=>combineSettings(picture,group,menu)).filter(Boolean);
}

export function changePicture(picture,key){
  if(!key)return picture;
  const row=key.includes('.')?combineSettings(picture,key.split('.')):variations(picture).find(choice=>choice.key===key);
  if(!row)throw new StudioError('Choose a variation offered for this starter.');
  return {...picture,[row.part]:{...picture[row.part],...row.patch}};
}

export function separateVariation(input){
  const match=typeof input==='string'&&/^([^~]+)(?:~([a-z]+-[a-z0-9]+(?:\.[a-z]+-[a-z0-9]+){0,2}))?$/u.exec(input);
  if(!match)throw new StudioError('Choose one starter and an optional variation.');
  return [match[1],match[2]];
}

export function variationSummary({plan,study,land,surface}){
  if(plan)return [sets[plan.set],lights[plan.light],...(plan.style?.mix?[stageStyles[plan.style.source]]:[]),
    plan.format==='tall'?'Vertical':'Widescreen',plan.shots.length+(plan.shots.length===1?' shot':' shots')].join(' · ');
  if(study)return [actions[study.kind],palettes[study.theme][0],study.size,24/study.step+' poses/s',...(study.place?[places[study.place]]:[])].join(' · ');
  return [surfaces[surface],...['landform','light','weather','wind'].map(k=>landFields[k][1][land[k]])].join(' · ');
}
