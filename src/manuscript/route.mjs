import {serveScreenplays} from '../screenplay/route.mjs';
import {serveOutlines,outlineReading} from './outline-route.mjs';
import {serveContinuity} from './continuity-route.mjs';
import {randomUUID} from 'node:crypto';
import {StudioError,choice} from '../studio-fields.mjs';
import {sceneFields,storyChecks} from '../story-lab/scene.mjs';
import {adaptFields as fields,adaptationScene} from '../story-lab/sketch.mjs';
import {chapterLimit,manuscriptPitch} from './store.mjs';
import {pitchOpenings} from '../production/plan.mjs';
import {sharedRule} from '../production/opening.mjs';
import {readingCopy,verifyCopy} from './reading-copy.mjs';
import {epub,readingHtml} from './formats.mjs';
import {servePlannedDraft} from './beat-route.mjs';
import {serveWriterRoom,writerChoices} from './writer-route.mjs';
import {crewOffer,serveCrew} from './crew-route.mjs';
import {filmFields} from './film.mjs';
import {previousFilm} from './rework.mjs';
import {affectedWork,reviewImpact} from './impact.mjs';
import {comparePassage} from './compare.mjs';
import {tourMiniature} from '../first-hour.mjs';
import {readAloud} from './narration-route.mjs';

const id='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const manuscriptRoute=new RegExp(`^/studio/projects/(new(?=/manuscript$)|${id})/manuscript(?:/(new|map|continuity|outlines|find|screenplays)|/(${id})(?:/(edit|decide|adapt|film|relink|crew|film-crew|compare|progress|impact|pitch|drafts|writers|listen))?|/(reading)(?:/(preview|arrange|html|epub|save))?)?$`);
const passageFormFields=['id','decision','start','end'];

// Keep the approved chapter and its editable text independent of the pitch.
function proposedLines(store,owner){
  const id=store.studioIdea(owner)?.intro_mission;
  if(!id)return;
  const meeting=store.missions.details(owner,id);
  const reply=meeting.tasks.at(-1)?.lead_proposal;
  if(!meeting.complete||meeting.stale||!reply)return;
  const {options,recommendation,storyAnchor}=JSON.parse(reply);
  if(options.every(o=>o.storyDraft?.book))return options.map((option,i)=>({
    label:(i===recommendation-1?'Recommendation':'Alternative')+' · '+option.title,
    line:option.storyDraft.book,check:option.tasks[0].instructions,anchor:storyAnchor
  }));
}
function offset(raw){
  if(!/^(?:0|[1-9]\d{0,4})$/u.test(raw))throw new StudioError('Select a passage in this chapter.');
  return Number(raw);
}
function sketch(input,prose){
  const scene=adaptationScene(input,prose);
  choice(scene.film,sceneFields.film[1],'film path');
  const checks=storyChecks(scene);
  if(checks.blocks.length)throw new StudioError(checks.blocks[0]);
  return scene;
}

async function readingDesk(p,step,view,tools){
  const {store,request,response,formData,check,page,render,redirect,query}=tools;
  const book=store.manuscript;
  const {editions}=book;
  const arrange=copy=>{
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'");
    return page(response,render({...view,reading:true,catalog:book.catalog(p),copy,shelf:editions.list(p)}));
  };
  if(request.method==='GET'&&!step&&query.has('edition')){
    const saved=editions.open(p,query.get('edition'),query.get('against'));
    return page(response,render({...view,reading:true,...saved,shelf:editions.list(p)}));
  }
  if(request.method==='GET'&&!step)return arrange(tools.query.has('outline')?
    outlineReading(book,p,tools.query.get('outline')):null);
  if(request.method!=='POST'||!step)throw new StudioError('Method not allowed.',405);
  const fields=['title','byline','language','selection'];
  if(step!=='preview')fields.push('review');
  const input=await formData(request,32*1024,fields);
  check();
  if(step==='save')return redirect(response,view.base+'/reading?edition='+editions.keep(p,input));
  const copy=readingCopy(book,p,input);
  if(step==='preview')return page(response,render({...view,reading:true,copy,saved:editions.saved(p,copy.review)}));
  verifyCopy(copy,input.review);
  if(step==='arrange')return arrange(copy);
  const portable=step==='epub';
  const bytes=portable?await epub(copy):Buffer.from(readingHtml(copy));
  check();
  response.setHeader('Content-Type',portable?'application/epub+zip':'text/html; charset=utf-8');
  response.setHeader('Content-Disposition',`attachment; filename="reading-copy.${step}"`);
  response.end(bytes);
}

export async function serveManuscript([,p,blank,revision,op,reading,step],tools){
  const {store,request,response,query,formData,check,page,render,redirect}=tools;
  const root='/studio/projects/'+p,base=root+'/manuscript';
  const book=store.manuscript,lab=store.storyLab;
  const get=request.method==='GET';
  if(p==='new'){
    if(get){
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
      return page(response,render({base,starting:true,next:randomUUID()}));
    }
    if(request.method!=='POST')throw new StudioError('Method not allowed.',405);
    const input=await formData(request,chapterLimit*9+4096,['id','work','title','body']);
    check();
    return redirect(response,'/studio/projects/'+book.start(input)+'/manuscript/'+input.id);
  }
  const project=store.project(p);
  if(blank==='screenplays')return serveScreenplays(p,project,root,base,tools);
  if(blank==='find'){
    if(query.size||!get&&request.method!=='POST')throw new StudioError('Use Find in this story.');
    response.setHeader('Cache-Control','private, no-store');
    const fields=get?null:await formData(request,2048,['q','scope'],['archive','page']);
    check();
    const finder=get?{}:book.find(p,{page:'1',...fields});
    return page(response,render({project,root,base,finder}));
  }
  if(blank==='outlines')return serveOutlines(p,project,root,base,tools);
  if(blank==='continuity')return serveContinuity(p,project,root,base,tools);
  if(op==='listen')return readAloud(p,revision,{project,root,base},tools);
  if(op==='writers')return serveWriterRoom(p,revision,tools);
  if(op==='drafts'&&query.get('with')?.startsWith('beat.'))
    return servePlannedDraft(p,revision,{root,base,project},tools);
  if(op==='drafts'){
    if(get){
      if(query.size&&(query.size!==1||!query.has('with')))throw new StudioError('Choose one other draft.');
      const first=book.open(p,revision),other=query.has('with')?query.get('with'):first.history.find(row=>row.id!==revision)?.id;
      if(other===revision)throw new StudioError('Choose two different drafts.');
      const alone=other==='single',second=other===undefined||alone?null:book.open(p,other);
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
      return page(response,render({base,root,project,drafts:{first,second,alone,choices:alone?[]:book.catalog(p),
        room:(second||alone)&&writerChoices(p,revision,alone?'single':second.id,tools)},next:randomUUID()}));
    }
    if(request.method!=='POST')throw new StudioError('Open the drafts to compare them.',405);
    if(query.size)throw new StudioError('Save from the comparison.');
    const fields=await formData(request,chapterLimit*9+14000,['id','second','parent','title','body','reason']);
    check();
    const result=book.combine(p,{...fields,first:revision,parent:fields.parent||null});
    return redirect(response,base+'/'+result.id);
  }
  if(blank==='map'){
    if(!get)throw new StudioError('Open the chapter map to review your adaptations.',405);
    return page(response,render({project,root,base,chapterMap:book.chapterMap(p,query)}));
  }
  if(op==='progress'){
    if(!get)throw new StudioError('Open the passage to follow it.',405);
    if(query.size!==3||!['decision','start','end'].every(k=>query.has(k)))
      throw new StudioError('Choose a selection in an approved chapter.');
    const pin={decision:query.get('decision'),start:offset(query.get('start')),end:offset(query.get('end'))};
    const progress=book.progress(p,revision,pin,store);
    response.setHeader('Cache-Control','private, no-store');
    return page(response,render({project,base,root,progress}));
  }
  if(op==='impact'){
    if(!get)throw new StudioError('Open the source review to check affected work.',405);
    const impact=reviewImpact(book,p,revision,query,offset);
    return page(response,render({project,base,impact}));
  }
  if(op==='pitch'){
    if(query.size)throw new StudioError('Open the pitch from a saved chapter.');
    if(get){
      book.open(p,revision);
      if(store.studioIdea(p))return redirect(response,root+'/idea');
      return page(response,render({pitch:true,base,project,revision,next:randomUUID(),
        formats:pitchOpenings,hasPlan:!!store.production.latest(p)}));
    }
    if(request.method!=='POST')throw new StudioError('Method not allowed.',405);
    const pitch=manuscriptPitch(await formData(request,16*1024,['requestId','formats','brief']));
    check();
    store.exploreIdea(pitch,{projectId:p,revision});
    return redirect(response,root+'/idea');
  }
  if(op==='compare'){
    if(!get)throw new StudioError('Open the passage to compare it.',405);
    const comparison=comparePassage(store,p,revision,query);
    const {film}=comparison;
    const example=tools.tour&&film&&tourMiniature(store,p,film.id);
    if(example){
      film.miniature=film.print?null:example.kind;
      if(tools.layoutExporter?.[example.kind])film.editSet=example;
    }
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; media-src 'self'");
    return page(response,render({project,root,base,comparison}));
  }
  if(op==='crew'||op==='film-crew')return serveCrew(p,revision,offset,tools,op==='film-crew');
  const format=query.get('format');
  const selecting=['film','play'].includes(format)&&(query.size===1||
    (query.size===4&&['start','end','decision'].every(k=>query.has(k))));
  const resume=query.size===1&&['take','crew','filmCrew'].some(k=>query.has(k));
  const rework=query.size===2&&query.has('source')&&(query.has('take')||query.has('board'));
  if(query.size&&!(get&&revision&&!op&&(selecting||resume||rework))&&
      !(get&&reading&&!step&&(query.size===1&&query.has('outline')||
        query.has('edition')&&query.size===1+Number(query.has('against')))))
    throw new StudioError('Open one chapter at a time.');
  if(reading)return readingDesk(p,step,{root,base,project},tools);
  if(get&&(!op||op==='edit')){
    const items=book.list(p);
    if(!revision&&!blank&&items.length)return redirect(response,base+'/'+items[0].id);
    const chapter=revision?book.open(p,revision):null;
    if(op==='edit'&&chapter.latest!==revision)throw new StudioError('Open the latest draft to make changes.',409);
    if(rework&&(chapter.accepted?.revision!==revision||chapter.accepted.id!==query.get('source')))
      throw new StudioError('Reopen the chapter map to choose the current approval.',409);
    const earlier=rework&&query.has('board')?previousFilm(store,p,chapter,query.get('board')):null;
    const prior=query.has('take')?lab.open(p,query.get('take')):null;
    if(rework&&prior&&!prior.passage?.changed)throw new StudioError('Choose a take from an earlier approval.',409);
    const crewId=query.get('crew')??query.get('filmCrew');
    if(crewId!==null&&!new RegExp('^'+id+'$').test(crewId))throw new StudioError('Choose a saved crew discussion.');
    const film=!!earlier||format==='film'||query.has('filmCrew');
    if(selecting&&chapter.accepted?.revision!==revision)throw new StudioError('Open the approved chapter first.',409);
    const selection=selecting&&query.size===4?{decision:query.get('decision'),start:offset(query.get('start')),end:offset(query.get('end'))}:null;
    if(selection&&(chapter.accepted.id!==selection.decision||book.passage(p,selection).changed))
      throw new StudioError('The passage changed. Select it again.',409);
    const offer=chapter&&!op&&!prior&&chapter.accepted?.revision===revision?crewOffer(p,chapter,tools,film):null;
    if(prior&&(prior.passage?.chapter!==chapter.chapter||prior.latest!==prior.id||chapter.accepted?.revision!==revision))
      throw new StudioError('Choose the active chapter and the latest take.',409);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
    const plan=store.production.latest(p);
    const rule=plan?.outputs.some(row=>row.kind==='book')?sharedRule(plan):null;
    return page(response,render({base,root,project,items,chapter,edit:!chapter||op==='edit',prior,rule,offer,crewId,
      affected:!op?affectedWork(book,p,chapter):null,
      combined:chapter&&!op?book.comparison(p,revision):null,
      hasPitch:!!store.studioIdea(p),
      film,rework,previousFilm:earlier,selection,films:chapter&&!op?store.chapterFilms.list(p,revision):[],
      lines:!chapter||op==='edit'?proposedLines(store,p):null,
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
  if(op==='film'){
    const {decision,start,end,...fields}=await formData(request,42*1024,[...passageFormFields,...filmFields]);
    check();
    const id=store.chapterFilms.save(p,revision,{decision,start:offset(start),end:offset(end)},fields);
    return redirect(response,root+'/content/storyboards/'+id+'#film-timing');
  }
  if(op!=='adapt'&&op!=='relink')throw new StudioError('Method not allowed.',405);
  const relink=op==='relink';
  const input=await formData(request,28000,[...passageFormFields,...(relink?['parent']:fields)],relink?['fact']:['reminder','leftValue','rightValue']);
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
