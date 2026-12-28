import {isDeepStrictEqual} from 'node:util';
import {filmScript} from './manuscript/film.mjs';
import {clockFilm} from './tide-clock/miniature.mjs';
import {pierFilm} from './pier/miniature.mjs';
import {book} from './manuscript/short-story.mjs';
import {borrowedHour,tideMarks} from './story-lab/borrowed-hour.mjs';

const requestId='a18082c8-e14d-4cb3-aa53-587b57e3acdd';
const opening='d3edb110-3624-407d-8fa2-d38e57996bb9',crossing='e5a7be66-7b7a-45e7-85ab-7ba03d5a79bc';
const film='d27938bd-5ae8-4eb3-9d01-ff10d978e3bb',game='93099b5b-58ff-425a-ad57-b012714fbed4';
const brief='A book, a film and a game about a keeper who can bring the lost ferry home. The school boat will disappear if she does. Even if the audience skips the opening, show what the key will cost.';

const camera={
  id:film,title:'One turn',format:'landscape',intent:'Hold on the hand until we know someone is pulling from the other side.',
  name1:'The last tick',frames1:'72',picture1:'The second hand twitches twice against the same tooth. All around it, clocks fall still.',notes1:'Stop the ticking one clock at a time.',
  name2:'How tall she got',frames2:'96',picture2:'Follow the worn edge of a chair up to the brass key. A geranium sits where a child once stood.',notes2:'A distant ferry bell rings once.',
  name3:'The other hand',frames3:'60',picture3:'Her fingers close around the key. Before she can wind it, the key turns against her palm.',notes3:'Let the brass scrape against the ring on her finger.'
};

const pier={
  id:'064927ca-a7bd-4161-86e0-fbf6b5c1bab6',title:'One place at the pier',format:'landscape',
  intent:'Wait for the cost of the crossing to register before offering the key.',
  name1:'The paper crown',frames1:'48',picture1:'He turns the crown. Two letters on the back. AD.',notes1:'Paper crackles.',
  name2:'The school boat',frames2:'72',picture2:'Through the yellow windows, twenty children bend to collect their bags.',notes2:'A zip catches.',
  name3:'The waterline',frames3:'36',picture3:'Dark water shows through their shoes.',notes3:'Cut the engine sound.'
};

function selection(draft,decision,from,through){
  const start=draft.body.indexOf(from);
  const end=through?draft.body.indexOf(through,start)+through.length:draft.body.length;
  return {decision,start,end};
}

const firstLines=selection(book[0],opening,'Behind her, the clocks');
const secondLines=selection(book[1],crossing,'“Dad,','There was room for one boat at the pier.');
const examples=new Map([
  [camera.id,{fields:camera,draft:book[0],lines:firstLines,film:clockFilm}],
  [pier.id,{fields:pier,draft:book[1],lines:secondLines,film:pierFilm}]
]);

// Match version one, even when there are later drafts. A similar title,
// borrowed IDs or matching durations alone cannot attach a film.
export function tourMiniature(store,p,id){
  const original=examples.get(id);
  if(!original)return null;
  const {fields,draft,lines,film}=original;
  const source=store.chapterFilms.origin(p,id,1);
  if(source?.changed!==false||source.decision!==lines.decision||source.revision!==draft.id||
    source.start!==lines.start||source.end!==lines.end)return null;
  const chapter=store.manuscript.open(p,draft.id);
  if(chapter.body!==draft.body||chapter.title!==draft.title)return null;
  const expected=filmScript(fields);
  const {title,format,intent,shots}=store.storyboards.get(p,id,1);
  const board={title,format,intent,shots:shots.map(({title,picture,notes})=>({title,picture,notes}))};
  return isDeepStrictEqual(source.frames,expected.frames)&&isDeepStrictEqual(board,expected.board)?film:null;
}

function source(store,p,draft,lines){
  const latest=store.manuscript.open(p,draft.id);
  if(!latest.lastDecision&&latest.latest===draft.id){
    store.manuscript.decide(p,{id:lines.decision,revision:draft.id,prior:null,action:'approve'});
  }else if(latest.accepted?.id!==lines.decision)return null;
  return lines;
}

// Called only by an explicit POST in the isolated first visit. No worker,
// model, external file, automatic take review or public release is involved.
export function openHour(store,mode){
  const p=store.exploreIdea({requestId,brief});
  if(!store.studioIdea(p).direction)store.chooseIdea(p,{briefId:requestId,direction:'interactive',
    title:borrowedHour.title,creator:'GameBrain demo crew',
    description:'One place left at the pier. A choice between two boats.'});
  const root='/studio/projects/'+p+'/manuscript/';
  if(mode==='morning')return '/studio/projects/'+p+'/story-lab/morning';
  const [first,second]=book;
  const started=store.chapterFilms.origin(p,film,1);
  const paired=mode==='crossing'&&store.chapterFilms.origin(p,pier.id,1);
  const scene=store.storyLab.list(p).some(t=>t.story===game);
  const cameraPath=root+first.id+'/compare?board='+film;
  const playPath=root+second.id+'/compare?take='+game+'&watch=scene';
  const pairedPath=root+second.id+'/compare?board='+pier.id+'&take='+game;
  if(started&&scene){
    if(mode==='opening')return cameraPath;
    if(mode==='hour')return playPath;
    if(paired)return pairedPath;
  }
  // Retrying after a partial first visit reuses the original three records.
  // These exact saves cannot replace a later draft or an author decision.
  for(const chapter of book)store.manuscript.save(p,{...chapter,parent:null});
  const one=source(store,p,first,firstLines);
  const two=source(store,p,second,secondLines);
  if(one&&!started)store.chapterFilms.save(p,first.id,one,camera);
  if(two&&!scene)store.storyLab.save(p,{id:game,parent:null,fact:null,passage:two,scene:borrowedHour},tideMarks);
  if(mode==='opening')return started||one?cameraPath:root+first.id;
  if(mode==='crossing'){
    if(two&&!paired)store.chapterFilms.save(p,second.id,two,pier);
    if(two||paired&&scene)return pairedPath;
  }
  return scene||two?playPath:root+second.id;
}
