import {StudioError} from '../studio-fields.mjs';
import {filmMark} from '../director/clock.mjs';

const missing=()=>{throw new StudioError('Choose a scene or film board from this chapter version.',404)};
const invalid=()=>{throw new StudioError('Open one take or one storyboard, or a pair from the same passage.')};
const id=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;

export function comparePassage(store,p,revision,query){
  const {manuscript:book,chapterFilms:films,storyLab:lab,storyboards}=store;
  if(!query.size)invalid();
  const mode=query.get('watch');
  const sceneOnly=mode==='scene',boardOnly=mode==='board';
  if(mode!==null&&!sceneOnly&&!boardOnly||
    sceneOnly&&(!query.has('take')||query.has('board'))||
    boardOnly&&(!query.has('board')||query.has('take')))invalid();
  const held=query.has('frame');
  if(held&&(!query.has('board')||!query.has('take'))||
    query.has('print')&&!query.has('board')||query.has('review')&&!held)invalid();
  for(const [key,value] of query){
    if(query.getAll(key).length!==1)invalid();
    if(key==='frame'){
      if(!/^(?:0|[1-9]\d{0,3})$/u.test(value))invalid();
    }else if(key!=='watch'&&(!['board','take','print','review'].includes(key)||!id.test(value)))invalid();
  }
  const requestedTake=query.get('take'),requestedBoard=query.get('board');
  const take=requestedTake?lab.open(p,requestedTake):null;
  const source=requestedBoard?films.origin(p,requestedBoard,1):take?.passage;
  if(!source||source.revision!==revision||take&&take.passage?.revision!==revision)missing();
  const {decision,start,end}=source;
  const pin={decision,start,end};
  const passage=book.passage(p,pin);
  const {takes:matches,boards}=book.adaptations(p,pin);
  const takes=boardOnly?[]:matches;
  if(take&&!takes.some(t=>t.id===requestedTake))
    throw new StudioError('These adaptations use different passages or approvals.',409);
  const review=query.get('review');
  if(review&&!take.reviews.some(r=>r.id===review&&r.decision==='approve'))
    throw new StudioError('Choose an approval from this take.',409);
  const mark=held?filmMark(source.frames,Number(query.get('frame'))):null;
  if(held&&!mark)throw new StudioError('Choose a frame inside this opening.');
  const chosen=sceneOnly?null:requestedBoard||boards[0]?.id;
  let film=null;
  if(chosen){
    const board=storyboards.get(p,chosen,1);
    const latest=storyboards.get(p,chosen).version;
    const {frames}=films.origin(p,chosen,1);
    const shots=board.shots.map(({title,picture,notes})=>({title,picture,notes}));
    const passes=store.chapterReels.history(p,chosen).map(({versionId,assetId,pinned,choices,report},i,all)=>
      ({versionId,assetId,pinned,number:all.length-i,...(report.quality&&{quality:report.quality}),sound:choices.some(c=>c.sound||c.effect),...(choices.some(c=>c.effect)&&{effects:true})}));
    // Holding the directions before a movie exists must never silently
    // attach a later render. A creator selects the pass to review.
    const print=query.has('print')?passes.find(item=>item.versionId===query.get('print')):held?null:passes[0];
    if(query.has('print')&&!print)throw new StudioError('Choose a rehearsal from this board.',404);
    film={id:chosen,title:board.title,latest,script:{board:{format:board.format,shots},frames},print,passes};
  }
  return {passage,film,take:take??(takes.length?lab.open(p,takes[0].id):null),takes,boards,mark,review};
}
