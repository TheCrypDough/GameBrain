import {StudioError} from '../studio-fields.mjs';
import {maxCues} from '../game-cinematics.mjs';
import {questMark} from '../quest/film.mjs';
import {places} from '../quest/track.mjs';
import {levelFootage} from './events.mjs';

// The saved set identifies the level. Coordinates can suggest a moment,
// never identify a game or authorize a change. Leave moved sets unselected.
function suggestions(level,piece,pair){
  const {genre,data}=level;
  if(genre!=='quest')return {events:levelFootage(genre)};
  const matches=places.filter((place,i)=>{
    const mark=questMark(data,i,pair);
    return ['x','y','z','height','yaw'].every(k=>mark[k]===piece[k]);
  });
  const events=levelFootage('questroads').map(([key,label])=>[
    key,key.startsWith('arrive-')?'Reach '+data[key.slice(7)]:label,key.startsWith('arrive-')?label:''
  ]);
  return {events,event:matches.length===1?'arrive-'+matches[0]:null};
}

export function levelReturn(store,p,record,take){
  if(!take)return;
  const level=store.levels.open(p,take);
  const {events,event}=suggestions(level,record.plan.piece,record.cast.length===2);
  if(!events)return;
  const root=store.levels.built(p,take);
  const revisions=root?[...store.levels.cuts(p,take),{id:root,label:store.revisionWebBuild(p,root).label,original:true}]:[];
  return {id:level.id,title:level.data.title,version:level.version,events,event,revisions};
}

function check(ok,message='Open this saved scene from the game that supplied its set.'){
  if(!ok)throw new StudioError(message,409);
}

// A shortcut into the existing editor. Never manufacture a Content Studio
// cut, reuse another movie's captions, or commit any changes on navigation.
export function onLocation({store,p,revisionId,source,previous},query){
  if(!query.has('onSet'))return;
  check(source.kind==='level'&&query.size===4&&['onSet','shot','movie','moment'].every(k=>query.get(k)));
  const take=query.get('onSet'),shot=query.get('shot'),movie=query.get('movie'),event=query.get('moment');
  const film=store.filmStage.find(p,take,shot);
  check(film?.pinned&&film.id===movie&&store.library.videoSource(p,movie,{optional:true}),
    'Pin this scene in Film stage and reopen it from there.');
  const {plan,number}=store.filmStage.open(p,take,shot);
  const level=store.library.levelSets.pinned(p).find(item=>item.version===plan.piece?.version);
  check(level&&store.levels.built(p,level.take)===revisionId);
  const saved=store.levels.open(p,level.take);
  const title=saved.data.title;
  const supported=source.events.has(event);
  const place=event.startsWith('arrive-')?event.slice(7):null;
  const arrival=place&&saved.genre==='quest'&&places.includes(place);
  check(supported||arrival);
  const rows=previous?.cues.slice()??[];
  const index=rows.findIndex(cue=>cue.event===event);
  const same=index!==-1&&rows[index].versionId===movie;
  const replace=index!==-1&&!same?event:null;
  const full=index===-1&&rows.length>=maxCues;
  // Older quests lack location events. Require a deliberate choice instead
  // of falling back to the first unrelated action in the game's menu.
  if(index===-1&&!full)rows.push({event:supported?event:'',versionId:movie});
  return {take,shot,number,movie,title,event:supported?event:null,version:saved.version,level:saved.id,full,replace,rows,same,
    position:full?null:index===-1?rows.length:index+1,
    label:supported?(arrival?saved.data[place]+' · ':'')+source.events.get(event):null};
}
