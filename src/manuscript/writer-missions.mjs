import {revealSummary} from './knowledge.mjs';
import {proposalSequence} from './outline-order.mjs';
import {reviewOrder,orderContribution,orderPacket} from './order-crew.mjs';
import {beatSource,outlineBeat} from './outline-beat.mjs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {StudioError} from '../studio-fields.mjs';
import {canConsultSpecialists,findSpecialist,specialistConsultant} from '../specialist-roster.mjs';
import {studioLead} from '../lead-review.mjs';
import {isSubscription} from '../subscriptions/host.mjs';
import {introducedWording,seatsFor,writerChecks,writerContribution,writerPacket} from './writer-crew.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function check(ok,message='Review the writing team and passages again.',status=409){
  if(!ok)throw new StudioError(message,status);
}
const shape=(item,keys)=>item&&typeof item==='object'&&!Array.isArray(item)&&
  Object.keys(item).length===keys.length&&keys.every(key=>Object.hasOwn(item,key));
const relevant=f=>!f.replacedBy&&f.medium==='both'&&f.place.kind==='project';
const summary=source=>[source.outline&&'Reading order · '+source.outline.medium+'\n'+source.outline.beats.map(b=>
  (b.number?'Beat '+b.number+' · ':'')+b.key+(source.outline.move===b.key?' (only this beat can move)':'')+(b.after?' after '+b.after:'')+' · '+b.title+(b.detail?'\n'+b.detail:'')).join('\n'),source.beat&&'Beat · '+source.beat.medium+'\n'+source.beat.focus,
  source.outline?.knowledge&&'Who knows what?\n'+revealSummary(source.outline.knowledge),
  ...(source.beat?.context??[]).map(x=>x.relation+'\n'+x.text),source.A&&'Draft A\n'+source.A,source.B&&'Draft B\n'+source.B,
  source.rule&&'Story rule · '+source.rule.title+'\n'+source.rule.direction,
  ...(source.references??[]).map(x=>x.topic+' · '+x.name+'\n'+x.guide+(x.passage?'\n'+x.passage:''))].filter(Boolean).join('\n\n');
const goal=ref=>(ref.version===4?'Read the selected sequence independently. Compare the recommendations and leave the order and story decisions to the author.':'Plan one beat, write independent alternatives, compare them and propose an edit for the author. Leave approvals and source drafts unchanged.')+
  (ref.direction?'\nAuthor direction · '+ref.direction:'');
const permission='Allow planning for Local specialist conversations in Missions.';

export function createWriterMissions({db,write,scope,insertScope,mission,create,tasks,insertTask,startReady,
  reviewWork,questionRequest,repairResult,batchIdPattern,consultations,manuscript,storyBible}){
  const recent=db.prepare(`SELECT m.id,m.state,m.created_at AS created,
    t.input ->> '$.writerRoom.direction' AS direction FROM mission m JOIN mission_task t ON t.mission_id=m.id AND t.position=1
    WHERE m.project_id=? AND t.input ->> '$.writerRoom.first'=? AND t.input ->> '$.writerRoom.second'=?
    ORDER BY m.rowid DESC LIMIT 24`);
  function choices(p,first,second){
    const rules=storyBible.read(p).facts.filter(relevant).map(({id,version,title})=>({id,version,title}));
    const medium=second==='order'?manuscript.outlines.open(p,first).medium:second.startsWith('beat.')?outlineBeat(manuscript,p,first,second).outline.medium:'book';
    return {rules,references:manuscript.continuity.eligible(p,medium),recent:recent.all(p,first,second)};
  }
  // Offsets are UTF-16 textarea positions in two immutable chapter versions.
  // Resolve the words here so repeated lines never pick the first match by accident.
  function resolve(p,ref){
    const order=ref?.version===4?reviewOrder(manuscript,p,ref):null;
    const planned=ref?.version===3;
    const keys=['version','first','second','rule','direction','writers',...(planned?['context','references']:['A','B'])];
    if(ref?.version===2)keys.push('references');
    check(order||shape(ref,keys)&&[1,2,3].includes(ref.version)&&ref.first!==ref.second&&ref.second!=='order');
    const crew=order?.crew??seatsFor(ref.writers);
    check(crew,'Invite two to four different writers.',400);
    check(typeof ref.direction==='string'&&ref.direction.length<=400&&ref.direction===ref.direction.trim()&&
      ref.direction.isWellFormed()&&!/[\x00-\x08\x0b-\x1f\x7f]/u.test(ref.direction),'Give up to 400 characters of plain direction.',400);
    const source={direction:ref.direction},labels={};
    const origin=planned?beatSource(manuscript,p,ref):order;
    if(order){source.outline=order.outline;Object.assign(labels,order.labels);}
    if(planned){
      source.beat=origin.beat;
      labels.beat=origin.label;
      check(Array.isArray(ref.references));
    }
    for(const [side,id] of planned||order?[]:[['A',ref.first],['B',ref.second]]){
      if(side==='B'&&id==='single'){check(ref.B===null,'Work from the selected chapter only.',400);continue;}
      const chapter=manuscript.open(p,id);
      labels[side]={title:chapter.title,version:chapter.version};
      const pin=ref[side];
      if(pin===null)continue;
      check(shape(pin,['start','end'])&&Number.isSafeInteger(pin.start)&&Number.isSafeInteger(pin.end)&&
        pin.start>=0&&pin.end<=chapter.body.length&&pin.end>pin.start&&pin.end-pin.start<=1500,
        'Highlight up to 1,500 characters in each excerpt.',400);
      labels[side].line=chapter.body.slice(0,pin.start).split('\n').length;
      const text=chapter.body.slice(pin.start,pin.end);
      check(text.isWellFormed()&&text.trim(),'Select some complete text for '+side+'.',400);
      source[side]=text;
    }
    check(order||planned||source.A||source.B,'Choose a passage from A, B or both.',400);
    let replaced=origin?.changed??false;
    if(ref.rule!==null){
      check(shape(ref.rule,['id','version'])&&Number.isSafeInteger(ref.rule.version)&&ref.rule.version>0);
      const match=f=>f.id===ref.rule.id&&f.version===ref.rule.version&&relevant(f);
      const rule=storyBible.read(p,ref.rule.version).facts.find(match);
      check(rule,'Choose a whole-project story rule.');
      source.rule={title:rule.title,direction:rule.direction};
      replaced||=!storyBible.read(p).facts.some(match);
    }
    if(ref.version===2||(planned||order)&&ref.references.length){
      const list=manuscript.continuity.packet(p,ref.references,origin?.medium);
      source.references=list.words;
      replaced||=list.changed;
    }
    return {crew,source,labels,replaced};
  }
  function preview(p,ref,host){
    const {source,labels,crew,replaced}=resolve(p,ref);
    check(!replaced,ref.version===4?'The outline, rule or guidance changed. Review the current version before inviting readers.':ref.version===3?'The outline, rule or guidance changed. Reopen the current beat.':ref.version===2?'A writing reference or rule changed. Review the current guidance before sending.':'This story rule has changed. Review the current one before inviting writers.');
    const current=scope(p);
    const scopeId=current?.id??'',mode=current?.mode??'mission';
    const seats=crew.map(({id,name,job,part})=>({id,name,job,part,model:consultations.modelReference(p,id)}));
    const receipt=hash(['writing-room',p,ref,source,seats,scopeId,mode,host]);
    return {receipt,source,labels,seats,scopeId,mode,blocked:current&&!canConsultSpecialists(current)?permission:''};
  }
  const continuation=db.prepare(`SELECT m.id FROM mission m JOIN mission_task t ON t.mission_id=m.id AND t.position=1
    WHERE m.project_id=? AND t.input ->> '$.writerContinue.from'=?`);
  function recovery(p,from,ref,host){
    const parent=mission(p,from),rows=tasks(from);
    const at=rows.findIndex(row=>row.run_state!=='completed');
    check(at>=0&&rows[at].run_state==='failed'&&parent.state==='ready'&&!continuation.get(p,from),
      'Reopen the stopped discussion before continuing.');
    const {retained,scopeId}=inspect(p,from,ref,at);
    const current=preview(p,ref,host);
    check(current.scopeId===scopeId&&parent.scope_id===scopeId);
    const carry={from,keep:retained};
    const seats=current.seats.slice(retained.length);
    // The invitation includes exactly the roles that would run on this attempt.
    const receipt=hash(['continue-writing',p,ref,carry,current.source,seats,scopeId,current.mode,host,rows[at].id]);
    return {...current,seats,receipt,carry};
  }
  function draft(p,ref,requestId,receipt,host,initial,validate,from=null,checkOffer=null){
    return write(()=>{
      check(typeof requestId==='string'&&batchIdPattern.test(requestId)&&typeof receipt==='string');
      const signature=hash(['writing-room',p,ref,requestId,receipt,...(from?[from]:[])]);
      const old=questionRequest(p,requestId);
      if(old){
        check(old.signature===signature);
        return old.id;
      }
      const offer=from?recovery(p,from,ref,host):preview(p,ref,host);
      check(offer.receipt===receipt);
      checkOffer?.(offer);
      check(!db.prepare('SELECT 1 FROM project_brief WHERE project_id=? AND id=?').get(p,requestId));
      let current=scope(p);
      if(!current&&initial&&!offer.scopeId){
        insertScope(p,initial,offer.mode,[specialistConsultant.id,studioLead.id].sort(),['plan']);
        current=scope(p);
      }
      check(canConsultSpecialists(current),permission);
      const id=create(p,{title:from?'Writing room · Continue with '+offer.seats[0].name:ref.version===4?'Outline · '+ref.writers.length+' independent readings':'Writing room · '+ref.writers.length+' independent drafts',goal:goal(ref)});
      const recipients=offer.seats.map(s=>s.name);
      for(const [i,seat] of offer.seats.entries()){
        const input=reviewWork(p,findSpecialist(seat.id),current);
        input.writerRoom=ref;
        if(offer.carry)input.writerContinue=offer.carry;
        input.specialistWork.canvasSource={kind:'direct',author:ref.version===4?'Selected sequence':ref.version===3?'Selected outline beat':'Selected writing excerpts',body:summary(offer.source),excerpt:true};
        input.canvasQuestion={scopeId:current.id,...(!i&&{requestId,signature,direct:true,recipients})};
        const task={roleId:seat.id,specialist:seat.name,agentId:specialistConsultant.id,action:'plan',instructions:seat.job};
        validate(task,input);
        insertTask(id,i+1,task,input);
      }
      if(current.mode==='yolo')startReady(id,current);
      return id;
    });
  }

  // Reuse immutable answers by their original project, task and delivery.
  // Store a flat list (at most six references), never copies of model replies
  // or a recursive dependency on every intervening attempt.
  function inspect(p,id,ref,count){
    const result=resolve(p,ref),{crew,source}=result;
    const local=tasks(id),parts=[],retained=[];
    check(local.length&&mission(p,id).goal===goal(ref)&&count>=0&&count<=local.length);
    const first=JSON.parse(local[0].input),scopeId=first.canvasQuestion.scopeId;
    const carry=first.writerContinue,prior=carry?.keep??[];
    check(Array.isArray(prior)&&prior.length+local.length===crew.length);
    const seen=new Map();
    const inherited=prior.map(item=>{
      if(!seen.has(item.mission)){
        const earlier=mission(p,item.mission);
        check(earlier.goal===goal(ref)&&earlier.scope_id===scopeId);
        seen.set(item.mission,tasks(item.mission));
      }
      const row=seen.get(item.mission).find(t=>t.id===item.task);
      check(row&&row.delivery_id===item.delivery);
      return row;
    });
    const rows=[...inherited,...local];
    for(const [i,row] of rows.entries()){
      const input=JSON.parse(row.input),work=input.specialistWork,seat=crew[i];
      const old=i<prior.length;
      if(!old)check(isDeepStrictEqual(input.writerContinue,carry));
      check(isDeepStrictEqual(input.writerRoom,ref)&&input.canvasQuestion?.scopeId===scopeId&&
        row.position+(input.writerContinue?.keep.length??0)===i+1&&
        row.specialist===seat.name&&row.instructions===seat.job&&row.agent_id===specialistConsultant.id&&row.action==='plan'&&
        input.reviewOnly&&work?.roleId===seat.id&&work.canvasSource?.body===summary(source));
      if(i>=prior.length+count)continue;
      const origin=old?prior[i].mission:id;
      const data=repairResult(origin,row.id,'ollama');
      check(row.run_state==='completed'&&row.delivery_id&&data?.writerPart&&(!isSubscription(input.specialistModel?.provider)||row.reply_service));
      const original=ref.version===4?orderContribution(orderPacket(crew,i,source,parts).packet,data.writerPart):
        writerContribution(seat,data.writerPart,ref.writers.length);
      check(original.answer===row.answer&&isDeepStrictEqual(data.writerPart,original.data.writerPart));
      const pin={mission:origin,task:row.id,delivery:row.delivery_id,
        stamp:hash([row.input,row.answer,row.reply_service,row.model_provider,row.local_model,row.model_digest])};
      if(old)check(isDeepStrictEqual(prior[i],pin));
      retained.push(pin);
      parts.push(original.data.writerPart);
    }
    return {...result,parts,scopeId,rows,retained,carried:prior.length,from:carry?.from};
  }
  function prepare(p,id,input,position){
    const {crew,source,parts,scopeId,replaced}=inspect(p,id,input.writerRoom,position-1);
    check(scope(p)?.id===scopeId&&!replaced);
    return (input.writerRoom.version===4?orderPacket:writerPacket)(crew,parts.length,source,parts);
  }
  function status(p,detail,first,second){
    const ref=JSON.parse(detail.tasks[0]?.input||'null')?.writerRoom;
    check(ref&&ref.first===first&&ref.second===second,'Open the discussion from its original writing selection.',404);
    const {id,state}=detail;
    const done=detail.tasks.findIndex(row=>row.run_state!=='completed');
    const {source,labels,crew,parts,scopeId,replaced,rows,from,carried}=inspect(p,id,ref,done<0?detail.tasks.length:done);
    const current=scope(p);
    const stale=replaced||current?.id!==scopeId||detail.stale;
    const stop=detail.tasks[done]?.run_state;
    const failed=stop==='failed';
    const held=['interrupted','cancelled','needs-evidence'].includes(stop);
    const next=failed?continuation.get(p,id)?.id:undefined;
    const action=detail.complete||failed||held?null:state==='ready'?'pause':stale?null:state==='draft'&&current.mode==='mission'?'approve':
      state==='paused'?'resume':null;
    const replies=rows.map((row,i)=>{
      const {name,part,job}=crew[i];
      return {name,part,job,...(i<carried&&{kept:true}),state:row.run_state,model:JSON.parse(row.input).specialistModel,
        service:row.reply_service?JSON.parse(row.reply_service):null,local:row.local_model&&row.model_provider+' · '+row.local_model,
        ...(part==='plan'&&parts[i]&&{introduced:introducedWording(source,parts[i])}),
        words:parts[i],checks:ref.version===4?[]:parts[i]&&writerChecks(crew[i],writerPacket(crew,i,source,parts.slice(0,i)).packet,parts[i])};
    });
    return {id,state,source,labels,replies,action,failed,held,from,next,reviewed:detail.reviewKey,stale,complete:detail.complete,
      ...(second==='single'&&{range:ref.A})};
  }
  // A continuation can expose an earlier answer. Pin the actual task as well
  // as the discussion the author was reading. Never infer credit by similarity.
  function linkOrder(p,before,{mission:id,seat},steps,medium){
    mission(p,id);
    const local=tasks(id);
    const ref=JSON.parse(local[0]?.input??'null')?.writerRoom;
    const mismatch='Choose the original proposal again or save without linking the reader.';
    check(ref?.version===4&&ref.first===before.id&&medium===before.medium,mismatch,400);
    const stop=local.findIndex(row=>row.run_state!=='completed');
    const {source,rows,parts}=inspect(p,id,ref,stop<0?local.length:stop);
    const reply=parts[seat];
    check(reply,mismatch,400);
    const indices=proposalSequence(source.outline,reply.order);
    const {start}=ref;
    check(indices.every((index,i)=>steps[start+i]?.key===before.steps[start+index].key),
      mismatch,400);
    return {task:rows[seat].id,mission:id,seat};
  }
  return {choices,preview,draft,prepare,status,recovery,linkOrder};
}
