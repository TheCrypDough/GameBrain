import {randomUUID} from 'node:crypto';
import {StudioError,choice} from '../studio-fields.mjs';
import {sceneFields,storyChecks} from '../story-lab/scene.mjs';
import {chapterLimit} from './store.mjs';

const id='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const manuscriptRoute=new RegExp(`^/studio/projects/(${id})/manuscript(?:/(new)|/(${id})(?:/(edit|decide|adapt|relink))?)?$`);
const fields=['title','actor','want','opening','clue','line','left','leftReply','leftLater','right','rightReply','rightLater','film'];
const passageFormFields=['id','decision','start','end'];
function offset(raw){
  if(!/^(?:0|[1-9]\d{0,4})$/u.test(raw))throw new StudioError('Select a passage in this chapter.');
  return Number(raw);
}
// A local paper rehearsal. Only the creator's audience cues enter the cards.
// The manuscript, character's goal and staging notes remain private.
function sketch(input,prose){
  const s=Object.fromEntries(fields.map(k=>[k,input[k].trim()]));
  const read=(...lines)=>Math.min(360,Math.max(72,...lines.map(t=>Math.ceil(t.split(/\s+/u).length*8))));
  const reveal=read(s.opening);
  const scene={...s,prose,style:'cards',secret:'',forbidden:'',
    pov:'Stay with '+s.actor+'. Limit the scene to the clue on screen.',
    voice:'Read as a caption. Check the voice before recording.',
    turn:'From noticing the clue to acting on it.',bridge:s.clue,
    theme:'What does this decision cost?',picture:s.opening,sound:'Leave space for the clue.',
    reminder:s.line,echo:s.clue,leftValue:s.left,rightValue:s.right,
    reveal,handoff:reveal+read(s.clue+' '+s.line),reaction:read(s.leftReply,s.rightReply),payoff:read(s.leftLater,s.rightLater)};
  choice(s.film,sceneFields.film[1],'film path');
  const checks=storyChecks(scene);
  if(checks.blocks.length)throw new StudioError(checks.blocks[0]);
  return scene;
}

export async function serveManuscript([,p,blank,revision,op],tools){
  const {store,request,response,query,formData,check,page,render,redirect}=tools;
  const root='/studio/projects/'+p,base=root+'/manuscript',project=store.project(p);
  const book=store.manuscript,lab=store.storyLab;
  const get=request.method==='GET';
  if(query.size&&!(get&&revision&&!op&&query.size===1&&query.has('take')))
    throw new StudioError('Open one chapter at a time.');
  if(get&&(!op||op==='edit')){
    const items=book.list(p);
    if(!revision&&!blank&&items.length)return redirect(response,base+'/'+items[0].id);
    const chapter=revision?book.open(p,revision):null;
    if(op==='edit'&&chapter.latest!==revision)throw new StudioError('Open the latest draft to make changes.',409);
    const prior=query.has('take')?lab.open(p,query.get('take')):null;
    if(prior&&(prior.passage?.chapter!==chapter.chapter||prior.latest!==prior.id||chapter.accepted?.revision!==revision))
      throw new StudioError('Choose the active chapter and the latest take.',409);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
    return page(response,render({base,root,project,items,chapter,edit:!chapter||op==='edit',prior,
      facts:prior?.source?lab.sources(p):[],takes:chapter?book.takes(p,revision):[],next:randomUUID(),approval:randomUUID()}));
  }
  if(request.method!=='POST'||blank||op==='edit')throw new StudioError('Method not allowed.',405);
  if(!revision){
    const input=await formData(request,chapterLimit*9+2048,['id','parent','title','body']);
    check();
    const saved=book.save(p,{...input,parent:input.parent||null});
    return redirect(response,base+'/'+saved.id);
  }
  if(op==='decide'){
    const input=await formData(request,1200,['id','action','prior']);
    check();
    book.decide(p,{...input,revision,prior:input.prior||null});
    return redirect(response,base+'/'+revision+(input.action==='approve'?'#adapt':''));
  }
  if(op!=='adapt'&&op!=='relink')throw new StudioError('Method not allowed.',405);
  const relink=op==='relink';
  const input=await formData(request,28000,[...passageFormFields,...(relink?['parent']:fields)],relink?['fact']:[]);
  check();
  const pin={decision:input.decision,start:offset(input.start),end:offset(input.end)};
  const source=book.passage(p,pin);
  if(source.revision!==revision)throw new StudioError('Choose the source in this chapter.',409);
  const previous=relink?lab.open(p,input.parent):null;
  if(previous&&previous.passage?.chapter!==source.chapter)
    throw new StudioError('Choose a previous take for this chapter.',409);
  let fact=null;
  if(previous?.source){
    if(input.fact!=='none'){
      const saved=lab.sources(p).find(f=>f.id+'.'+f.version===input.fact);
      if(!saved)throw new StudioError('Choose the current story fact.',409);
      fact={id:saved.id,version:saved.version};
    }
  }else if(input.fact!==undefined)throw new StudioError('Review the original source.');
  const scene=previous?previous.scene:sketch(input,source.text);
  const take=lab.save(p,{id:input.id,parent:previous?.id??null,fact,scene,passage:pin});
  return redirect(response,root+'/story-lab/'+take.id);
}
