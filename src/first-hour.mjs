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

function source(store,p,draft,decision,from,through){
  const latest=store.manuscript.open(p,draft.id);
  if(!latest.lastDecision&&latest.latest===draft.id){
    store.manuscript.decide(p,{id:decision,revision:draft.id,prior:null,action:'approve'});
  }else if(latest.accepted?.id!==decision)return null;
  const start=draft.body.indexOf(from);
  const end=through?draft.body.indexOf(through,start)+through.length:draft.body.length;
  return {decision,start,end};
}

// Called only by an explicit POST in the isolated first visit. No worker,
// model, external file, automatic take review or public release is involved.
export function openHour(store,firstShot){
  const p=store.exploreIdea({requestId,brief});
  if(!store.studioIdea(p).direction)store.chooseIdea(p,{briefId:requestId,direction:'interactive',
    title:borrowedHour.title,creator:'GameBrain demo crew',
    description:'One place left at the pier. A choice between two boats.'});
  const root='/studio/projects/'+p+'/manuscript/';
  const [first,second]=book;
  const started=store.chapterFilms.origin(p,film,1);
  const scene=store.storyLab.list(p).some(t=>t.story===game);
  const cameraPath=root+first.id+'/compare?board='+film;
  const playPath=root+second.id+'/compare?take='+game;
  if(started&&scene)return firstShot?cameraPath:playPath;
  // Retrying after a partial first visit reuses the original three records.
  // These exact saves cannot replace a later draft or an author decision.
  for(const chapter of book)store.manuscript.save(p,{...chapter,parent:null});
  const one=source(store,p,first,opening,'Behind her, the clocks');
  const two=source(store,p,second,crossing,'“Dad,','There was room for one boat at the pier.');
  if(one&&!started)store.chapterFilms.save(p,first.id,one,camera);
  if(two&&!scene)store.storyLab.save(p,{id:game,parent:null,fact:null,passage:two,scene:borrowedHour},tideMarks);
  if(firstShot)return started||one?cameraPath:root+first.id;
  return scene||two?playPath:root+second.id;
}
