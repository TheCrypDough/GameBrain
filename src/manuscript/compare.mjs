import {StudioError} from '../studio-fields.mjs';

const missing=()=>{throw new StudioError('Choose a scene or film board from this chapter version.',404)};
const invalid=()=>{throw new StudioError('Open one take or one storyboard, or a pair from the same passage.')};
const id=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;

export function comparePassage(store,p,revision,query){
  const {manuscript:book,chapterFilms:films,storyLab:lab,storyboards}=store;
  if(!query.size)invalid();
  const sceneOnly=query.has('watch');
  if(sceneOnly&&(query.get('watch')!=='scene'||!query.has('take')||query.has('board')))invalid();
  for(const [key,value] of query){
    if(query.getAll(key).length!==1)invalid();
    if(key!=='watch'&&(!['board','take'].includes(key)||!id.test(value)))invalid();
  }
  const requestedTake=query.get('take'),requestedBoard=query.get('board');
  const take=requestedTake?lab.open(p,requestedTake):null;
  const source=requestedBoard?films.origin(p,requestedBoard,1):take?.passage;
  if(!source||source.revision!==revision||take&&take.passage?.revision!==revision)missing();
  const {decision,start,end}=source;
  const pin={decision,start,end};
  const passage=book.passage(p,pin);
  const {takes,boards}=book.adaptations(p,pin);
  if(take&&!takes.some(t=>t.id===requestedTake))
    throw new StudioError('These adaptations use different passages or approvals.',409);
  const chosen=sceneOnly?null:requestedBoard||boards[0]?.id;
  let film=null;
  if(chosen){
    const board=storyboards.get(p,chosen,1);
    const latest=storyboards.get(p,chosen).version;
    const {frames}=films.origin(p,chosen,1);
    const shots=board.shots.map(({title,picture,notes})=>({title,picture,notes}));
    film={id:chosen,title:board.title,latest,script:{board:{format:board.format,shots},frames},
      print:store.chapterReels.history(p,chosen)[0]};
  }
  return {passage,film,take:take??(takes.length?lab.open(p,takes[0].id):null),takes,boards};
}
