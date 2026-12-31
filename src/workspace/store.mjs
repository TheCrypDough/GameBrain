import {auditionPiece,checkStory,selectedStory,staleStory,storyLine} from '../manuscript/casting-guidance.mjs';
import {timingRef} from './timing-page.mjs';
import {preciseJob,answerKinds} from './precise.mjs';
import {phrases,omitLine,offBrief} from './wording.mjs';
import {draftStamp} from './critique-store.mjs';
import {inviteDepartments} from './meeting.mjs';
import {matchBrief} from '../crew-vocabulary.mjs';
import {approvalWording} from './claims.mjs';
import {confirmedOrder,repeatableTeam} from './conversation.mjs';
import {lineupReplies,gather,sheetReplies} from './collect.mjs';
import {crewChecks} from './field-checks.mjs';
import {stepBrief} from './step-brief.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {crewDesk} from './crew-desk.mjs';
import {crewCollaborations} from './crew-work.mjs';
import {staffing,samePair} from './staff-store.mjs';
import {playReviews} from '../rule-lab/review-store.mjs';
import {ruleGames} from '../rule-lab/game-store.mjs';
import {ruleTrials} from '../rule-lab/store.mjs';
import {exposureSheets} from '../exposure/store.mjs';
import {studyComparisons} from './study-comparisons.mjs';
import {studyEdits} from './study-edits.mjs';
import {studyChoices} from './study-choice.mjs';
import {lineupWriter} from './lineup-transaction.mjs';
import {crewLineups} from './lineup-store.mjs';
import {protectFields,instruction,lockedValues,triples} from './decisions.mjs';
import {sequencePlan,incoming,connectionFields,inputsFor} from './sequence.mjs';
import {passage,sourceParts,selectedParts,sourceKey} from './handoff.mjs';
import {protectedInput} from './brief-check.mjs';
import {randomUUID} from 'node:crypto';
import {StudioError,required} from '../studio-fields.mjs';
import {guidedCrewLimit} from '../creative-guide.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {roleSkill} from '../role-skills.mjs';
import {sceneAssignment} from '../scene-assignment.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {encounterPlan,encounterLinks} from '../figure/inside-roles.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {placementReader} from '../levels/moment-store.mjs';
import {playbackLine,playbackNote} from '../levels/placement-note.mjs';
import {briefLimit,leads,suggest} from './suggest.mjs';
import {workflows} from './workflows.mjs';
import {earlierCelJob,targetLine,validTarget} from '../cels/target.mjs';
import {returnSource} from './redraft.mjs';
import {readContribution} from './contribution.mjs';
import {projectProposals} from './role-work.mjs';
import {lessonJob,lessonGoal,lessonTest,lessonFields} from './teaching.mjs';
import {expectedShape} from './deliverable.mjs';

export const workspaceSchema=`
  CREATE TABLE IF NOT EXISTS crew_workflow (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL, request TEXT NOT NULL,
    parent TEXT REFERENCES crew_workflow(id), definition TEXT NOT NULL CHECK(json_valid(definition)),
    created_at TEXT NOT NULL,
    UNIQUE(project_id,version), UNIQUE(project_id,request)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS workflow_decision (
    id TEXT PRIMARY KEY, workflow TEXT NOT NULL REFERENCES crew_workflow(id),
    state TEXT NOT NULL CHECK(state IN ('continue','changes','complete')),
    result TEXT NOT NULL, revision TEXT REFERENCES revision(id), created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS workflow_choices ON workflow_decision(workflow);
  CREATE INDEX IF NOT EXISTS workflow_children ON crew_workflow(parent);
  CREATE INDEX IF NOT EXISTS workflow_replies ON creative_discussion(project_id,subject);
  PRAGMA user_version = 173;
`;

function check(ok,message='Check the workflow fields.',status=400){
  if(!ok)throw new StudioError(message,status);
}
function fields(value,...names){
  check(value&&typeof value==='object'&&!Array.isArray(value)&&names.length===Object.keys(value).length
    &&names.every(n=>Object.hasOwn(value,n)));
}
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);
function clean(raw,label,limit){
  const value=required(raw,label,limit);
  check(value.isWellFormed()&&!/[\p{Cc}]/u.test(value.replace(/[\t\n\r]/gu,'')),'Use plain text.');
  return value.replace(/\r\n?/gu,'\n');
}

export {draft as workflowMessage};
const changeMessage='A project decision changed. Return to the conversation and choose current decisions for a new follow-up.';

function sharedLine(d){
  return (d.outcome==='accepted'?'Creator accepted':'Creator rejected')+' · '+d.title+' — '+d.direction;
}

// Decisions are immutable. A revision adds a new ID, leaving the original
// wording in the private record of each earlier, already approved assignment.
function currentDirections(db,p,ids,prior){
  check(Array.isArray(ids)&&ids.length>=1&&ids.length<=3&&ids.every(uuid)&&new Set(ids).size===ids.length,
    'Choose up to three different decisions.');
  const get=db.prepare(`SELECT d.id,d.title,d.outcome,d.direction FROM project_decision d
    WHERE d.project_id=? AND d.id=? AND NOT EXISTS (SELECT 1 FROM project_decision n WHERE n.supersedes=d.id)`);
  return ids.map(id=>{
    const found=prior?prior.find(d=>d.id===id):get.get(p,id);
    check(found,changeMessage,409);
    return {...found};
  });
}

function changed(db,p,plan){
  if(plan.castGuide&&staleStory(db,p,plan.castGuide))return true;
  if(!plan.directions)return false;
  try{
    const rows=currentDirections(db,p,plan.directions.map(d=>d.id));
    return rows.some((row,i)=>sharedLine(row)!==sharedLine(plan.directions[i]));
  }catch(error){
    if(error instanceof StudioError&&error.status===409)return true;
    throw error;
  }
}

export const correctionLimit=280;
const prefix='Creator correction · ';
// Everyone in an edit round receives the same immutable menu. Show
// that menu once in the shared message and bind it for each person.
function sharedInstructions(plan){
  return plan.key==='edit-round'?
    ['Starting point · '+plan.need.start,'Available edits · '+plan.need.menu]:
    (plan.locks??[]).map(instruction);
}

function draft(plan){
  const {goal,brief,test,jobs}=plan;
  return reviewQuestions([brief,plan.castGuide&&storyLine(plan.castGuide),targetLine(plan.timing),...(plan.directions??[]).map(sharedLine),...(plan.inputs??[]).map(passage),...sharedInstructions(plan),
    plan.playback&&playbackLine(plan.playback),plan.correction&&prefix+plan.correction.text,omitLine(plan.correction?.omit),goal,test].filter(Boolean),
    Object.fromEntries(jobs.map(([id,work])=>[id,findSpecialist(id).name+' · '+work])));
}

export function individualPlan(role,brief,teach=false,need=undefined){
  const member=findSpecialist(role);
  check(member,'Choose someone from the Studio team.');
  if(need!==undefined){
    const job=preciseJob(need);
    check(!teach&&job,'Choose one response. Check the alternatives, fixed case or frame range.');
    const {goal,test}=answerKinds[need.type];
    const plan={key:'solo',title:member.name,lead:null,jobs:[[role,job]],brief,goal,test,need};
    if(need.type==='compare')return protectFields(plan,[[role,'optionA',need.optionA],[role,'optionB',need.optionB]]);
    if(need.type==='edit')return protectFields(plan,[[role,'start',need.start],[role,'menu',need.menu]]);
    return need.type==='review'?protectFields(plan,[[role,'reference',need.reference]]):plan;
  }
  if(teach)return {key:'solo',title:member.name,lead:null,jobs:[[role,lessonJob]],brief,
    goal:lessonGoal,test:lessonTest,teach:true};
  const skill=roleSkill(role);
  return {key:'solo',title:member.name,lead:null,jobs:[[role,skill.purpose]],brief,
    goal:'Give me one usable proposal for this request.',test:sceneAssignment(role,brief,skill.relatedChecks)?.test??skill.check};
}

export function standard(key,brief,media,response){
  if(key.startsWith('@'))return individualPlan(key.slice(1),brief,false,response?{type:response}:undefined);
  const {title,goal,test}=workflows.get(key);
  const {lead,jobs}=suggest(brief,media,key);
  return {key,title,lead,jobs,brief,goal,test};
}
export function prepared(plan){
  if(!plan.lead)return {key:'solo',role:plan.jobs[0][0],brief:plan.brief,...(plan.teach&&{teach:true}),...(plan.need&&{need:plan.need}),
    ...(plan.locks&&!plan.need&&{keep:triples(plan.locks)})};
  const {title,locks,sequence,levelTake,castTake,castGuide,castPiece,...fields}=plan;
  return {...fields,...(locks&&{keep:triples(locks)}),...(sequence&&{passes:connectionFields(sequence)})};
}

function definition(data){
  if(data?.key==='solo'){
    const keeping=Object.hasOwn(data,'keep');
    fields(data,'key','role','brief',...(data.teach===true?['teach']:[]),...(Object.hasOwn(data,'need')?['need']:keeping&&!data.teach?['keep']:[]));
    check(data.need?.type!=='edit','Start an editor proposal from your original controls.');
    const solo=individualPlan(data.role,clean(data.brief,'Request',briefLimit),data.teach,data.need);
    const plan=keeping?protectFields(solo,data.keep):solo;
    check(draft(plan).question.length<=specialistMessageLimit,'Shorten the request to fit one Canvas message.');
    return plan;
  }
  const timed=data&&Object.hasOwn(data,'timing');
  const keeping=data&&Object.hasOwn(data,'keep');
  const connected=data&&Object.hasOwn(data,'passes');
  fields(data,'key','lead','brief','goal','test','jobs',...(timed?['timing']:[]),...(keeping?['keep']:[]),
    ...(connected?['passes']:[]));
  const {key,lead,jobs}=data;
  check(workflows.has(key)&&leads.has(lead),'Select a workflow and lead.');
  check(Array.isArray(jobs)&&jobs.length>=2&&jobs.length<=guidedCrewLimit,'Assign two to six people plus a lead.');
  const people=new Set([lead]);
  const tasks=jobs.map(job=>{
    check(Array.isArray(job)&&job.length===2&&typeof job[0]==='string'&&findSpecialist(job[0])&&!people.has(job[0]),
      'Choose each person once, including the lead.');
    people.add(job[0]);
    return [job[0],clean(job[1],'Assignment',240)];
  });
  const plan={key,title:workflows.get(key).title,lead,jobs:tasks,
    brief:data.brief===''?'':clean(data.brief,'Request',briefLimit),
    goal:clean(data.goal,'Goal',240),test:clean(data.test,'Check',240)};
  if(timed){
    const accepted=new Map(workflows.get('cel').jobs).get('cel-animator');
    check(key==='cel'&&validTarget(data.timing)&&tasks.some(([id,job])=>
      id==='cel-animator'&&(job===accepted||job===earlierCelJob)),
      'Use the Cel Animator’s standard assignment or switch to free timing.');
    const {count,fps,last}=data.timing;
    plan.timing={count,fps,last,...(data.timing.frames&&{frames:data.timing.frames})};
  }
  const combined=keeping?protectFields(plan,data.keep):plan;
  check(draft(combined).question.length<=specialistMessageLimit,
    'Shorten the request or assignments to fit one Canvas message.');
  return connected?sequencePlan(combined,data.passes):combined;
}

export function projectWorkflows(db,write,project,revision,insertRevision){
  const placements=placementReader(db);
  const {link,...lineups}=crewLineups(db,write,project);
  const staff=staffing(db,write,project,lineups);
  const collaborations=crewCollaborations(db,write,staff,save);
  const desk=crewDesk(db,write,{staff,lineups,collaborations,project,details,draft,insert,individualPlan,clean,fields,uuid});
  const recent=db.prepare(`SELECT d.id,d.state,d.result,d.revision,d.created_at,r.label
    FROM workflow_decision d LEFT JOIN revision r ON r.id=d.revision
    WHERE d.workflow=? ORDER BY d.rowid DESC LIMIT 1`);
  const openRow=db.prepare('SELECT * FROM crew_workflow WHERE project_id=? AND id=?');
  function open(p,id){
    check(uuid(id));
    const row=openRow.get(p,id);
    check(row,'Choose a workflow from this project.',404);
    const plan=JSON.parse(row.definition);
    const revised=changed(db,p,plan);
    const home=plan.castPiece??plan.castGuide?.piece;
    return {id,version:row.version,parent:row.parent,plan,created:row.created_at,...(revised&&{revised:true}),
      ...(home&&{auditionPiece:auditionPiece(db,p,home)}),
      latest:recent.get(id)??null};
  }
  // Only the matching editor supplies a private clip binding. A custom
  // Workspace plan can use the same roles but cannot claim that source.
  function save(p,body,transaction){
    return writePlan(p,body,transaction);
  }
  function planLevel(p,request,brief,take,passes,fixedChoices,team=take.genre){
    check(team===take.genre||team==='npcreply'&&take.genre==='quest');
    const {key,lead,goal,test,jobs}=workflows.get(team);
    return writePlan(p,{request,parent:null,plan:{key,lead,goal,test,jobs,brief}},undefined,
      {levelTake:take.id,passes,fixedChoices});
  }
  function planCamera(p,request,brief,cameraTake,cameraFrame,cameraLayer,passes,fixedChoices){
    const {key,lead,goal,test,jobs}=workflows.get('framecamera');
    return writePlan(p,{request,parent:null,plan:{key,lead,goal,test,jobs,brief}},undefined,{cameraTake,cameraFrame,cameraLayer,passes,fixedChoices});
  }
  function planAudition(p,request,brief,castTake,passes,fixedChoices,story,piece=null){
    const {key,lead,goal,test,jobs}=workflows.get('wardrobe');
    return writePlan(p,{request,parent:null,plan:{key,lead,goal,test,jobs,brief}},undefined,
      {castTake,passes,fixedChoices,...(piece&&{castPiece:piece}),...(story&&{castGuide:selectedStory(db,p,story)})});
  }
  function planPose(p,request,brief,poseTake,poseFrame,passes,face=false){
    const {key,lead,goal,test,jobs}=workflows.get(face?'facekey':'posecrew');
    return writePlan(p,{request,parent:null,plan:{key,lead,goal,test,jobs,brief}},undefined,{poseTake,poseFrame,passes});
  }
  function planMovement(p,request,brief,motionTake,passes,pace){
    const {key,lead,goal,test,jobs}=workflows.get('miniature');
    return writePlan(p,{request,parent:null,plan:{key,lead,goal,test,jobs,brief}},undefined,{motionTake,passes,...(pace&&{pace})});
  }
  function planReturn(p,request,brief,payoff,passes){
    const {key,lead,goal,test,jobs}=workflows.get('payoff');
    return writePlan(p,{request,parent:null,plan:{key,lead,goal,test,jobs,brief}},undefined,{payoff,passes});
  }
  function planStage(p,request,brief,inside,passes,encounterLocks){
    if(encounterLocks)return writePlan(p,{request,parent:null,plan:{...encounterPlan,brief}},undefined,
      {inside,passes:encounterLinks,fixedChoices:encounterLocks});
    const {key,lead,goal,test,jobs}=workflows.get('takeover');
    return writePlan(p,{request,parent:null,plan:{key,lead,goal,test,jobs,brief}},undefined,{inside,passes});
  }
  function planVisit(p,request,brief,visit,passes,choices){
    const {key,lead,goal,test,jobs}=workflows.get('companion');
    return writePlan(p,{request,parent:null,plan:{key,lead,goal,test,jobs,brief}},undefined,{visit,passes,fixedChoices:choices});
  }
  function planCut(p,request,brief,cut,passes,fixedChoices){
    const {key,lead,goal,test,jobs}=workflows.get('intercut');
    return writePlan(p,{request,parent:null,plan:{key,lead,goal,test,jobs,brief}},undefined,{cut,passes,fixedChoices});
  }
  function followMeeting(p,parent,data,prior){
    const include=Object.hasOwn(data,'directions');
    fields(data,'key','turn','who','brief','selected','teach',...(Object.hasOwn(data,'need')?['need']:[]),...(include?['directions']:[]));
    const {turn,who,selected,teach}=data;
    check(uuid(parent)&&uuid(turn)&&typeof teach==='boolean'&&Array.isArray(selected)&&
      (who===null?!teach&&!Object.hasOwn(data,'need'):typeof who==='string'),'Choose this meeting or one of its speakers.');
    const brief=clean(data.brief,'Question',briefLimit);
    const source=details(p,parent,turn);
    const thread=source.threads.find(item=>item.mission===turn&&item.connected);
    check(thread&&source.entry.plan.sequence,'Open the connected conversation before continuing.',404);
    const previous=source.entry.plan;
    let plan;
    if(who){
      check(thread.tasks.some(item=>item.role===who),'Choose one person from this conversation.');
      check(!matchBrief(brief).omitted.includes(who),'Choose a speaker you have not excluded.');
      check(data.need?.type!=='edit','Open the editor to propose a change.');
      plan=individualPlan(who,brief,teach,data.need);
    }else if(!previous.meeting){
      check(repeatableTeam(previous),'Choose an individual to follow up on a custom assignment.');
      const {key,lead}=previous;
      const {title,goal,test,jobs}=workflows.get(key);
      const {omitted}=matchBrief(brief);
      check(!omitted.includes(lead)&&jobs.every(([role])=>!omitted.includes(role)),
        'The question excludes someone on this team. Address it to a single person or plan another team.');
      plan=sequencePlan({key,title,goal,test,jobs,lead,brief},connectionFields(previous.sequence));
    }else{
      const departments=previous.meeting.all?'all':previous.jobs.slice(1,-2).map(([role])=>role);
      plan=inviteDepartments({target:previous.meeting.target,departments,brief},project(p).media);
      const pool=previous.meeting.jobs;
      if(pool){
        plan.meeting.jobs=plan.meeting.jobs.filter(([role])=>pool.some(([id])=>role===id));
        check(plan.meeting.jobs.length,'The follow-up excludes all remaining makers. Start a new meeting to change the roster.');
      }
      check(plan.lead===previous.lead&&previous.jobs.length===plan.jobs.length&&
        previous.jobs.every(([role],i)=>role===plan.jobs[i][0]),'The agenda changed. Open a new meeting.',409);
      // Reuse just the saved routes. Never forward a hidden field, previous
      // decision or original request to a participant of this next turn.
      const passes=connectionFields(previous.sequence);
      plan=sequencePlan(plan,passes);
    }
    if(selected.length){
      const pool=sourceParts(source).filter(part=>!part.sheet&&part.mission===turn&&
        thread.tasks.some(task=>task.id===part.task&&task.contribution));
      plan.inputs=selectedParts(pool,selected);
    }
    if(include)plan.directions=currentDirections(db,p,data.directions,prior?JSON.parse(prior.definition).directions??[]:null);
    plan.discussion={workflow:parent,turn};
    const excess=draft(plan).question.length-specialistMessageLimit;
    check(excess<=0,'Shorten the question or remove at least '+excess+' characters from the selected replies or decisions.');
    return plan;
  }
  function correct(p,parent,input,prior){
    fields(input,'key','text','task','stamp',...(Object.hasOwn(input,'omit')?['omit']:[]));
    check(parent!==null,'Choose the workflow you want to correct.');
    const source=open(p,parent);
    const {task,stamp}=input;
    const text=clean(input.text,'Correction',correctionLimit);
    check(!/[\r\n\t]/u.test(text),'Put the correction on one line.');
    const omit=phrases(input.omit===undefined?[]:input.omit);
    check(omit,'Choose up to six distinct words or phrases of 48 characters each.');
    const correction={text};
    if(task!==null||stamp!==null){
      check(uuid(task)&&typeof stamp==='string'&&/^[a-f0-9]{64}$/u.test(stamp),'Choose a reply from this workflow.');
      const existing=prior?.parent===parent&&JSON.parse(prior.definition).correction;
      const inherited=source.plan.correction;
      if(existing?.task===task&&existing.stamp===stamp)Object.assign(correction,existing,{text});
      else if(inherited?.task===task&&inherited.stamp===stamp)Object.assign(correction,inherited,{text});
      else{
        const threads=details(p,parent).threads;
        const thread=threads.find(row=>row.tasks.some(t=>t.id===task));
        const item=thread?.tasks.find(t=>t.id===task);
        check(item?.contribution&&draftStamp(item)===stamp,'This reply changed. Reopen the workflow or remove the link.',409);
        Object.assign(correction,{task,stamp,mission:thread.mission,role:item.role});
      }
    }
    delete correction.omit;
    if(omit.length)correction.omit=omit;
    check(!source.revised||prior,changeMessage,409);
    // Private attribution stays on the new version. The draft only discloses
    // the correction plus the shared material already assigned in the parent.
    const plan={...source.plan,correction};
    check(draft(plan).question.length<=specialistMessageLimit,'Shorten the correction to fit the shared message.');
    return plan;
  }
  // Only the worker supplies an active lineup token. Re-open the exact
  // project slots, never accept caller-supplied excerpts or source labels.
  function joinTransfers(p,body,token,reviewed){
    check(token!==undefined&&uuid(body?.stage?.id));
    // Only a live handoff decision can supply excerpts revalidated in
    // this transaction. The request itself contains references only.
    return writePlan(p,body,token,undefined,reviewed??true);
  }
  function reviewInputs(p,parent,input,prior){
    fields(input,'key','drop','direction');
    check(parent!==null&&typeof input.direction==='string','Choose the assignment to review.');
    const source=open(p,parent);
    check(!source.revised||prior,changeMessage,409);
    const plan={...source.plan};
    check(plan.inputs?.length,'Choose an assignment with shared details.');
    const removed=selectedParts(plan.inputs,input.drop);
    check(!removed.some(protectedInput),'Keep creator wording and directions with this request.');
    const keys=new Set(removed.map(sourceKey));
    plan.inputs=plan.inputs.filter(row=>!keys.has(sourceKey(row)));
    if(!plan.inputs.length)delete plan.inputs;
    if(input.direction){
      check(!plan.correction,'This request already has a correction. Review it in the new version.');
      const text=clean(input.direction,'Direction',correctionLimit);
      check(!/[\r\n\t]/u.test(text),'Put the direction on one line.');
      plan.correction={text};
    }
    check(draft(plan).question.length<=specialistMessageLimit,'Shorten the direction to fit the shared message.');
    return plan;
  }

  function writePlan(p,body,transaction,cinema,joining=false){
    return lineupWriter(db,write,transaction)(()=>{
      project(p);
      fields(body,'request','parent','plan',...(body&&Object.hasOwn(body,'stage')?['stage']:[]));
      const {request,parent}=body;
      check(uuid(request));
      if(parent!==null)open(p,parent);
      const prior=db.prepare('SELECT * FROM crew_workflow WHERE project_id=? AND request=?').get(p,request);
      const hasInputs=body.plan&&Object.hasOwn(body.plan,'take');
      const {take,...rest}=hasInputs?body.plan:{};
      let plan;
      if(body.plan?.key==='correct'){
        check(!Object.hasOwn(body,'stage')&&!cinema,'Save the correction separately from the lineup.');
        plan=correct(p,parent,body.plan,prior);
      }else if(body.plan?.key==='placement-review'){
        fields(body.plan,'key','comparison','start','end','question');
        check(parent&&!Object.hasOwn(body,'stage')&&!cinema&&!joining,'Use a saved film placement comparison.');
        const original=open(p,parent);
        check(!original.revised||prior,changeMessage,409);
        const playback=playbackNote(original,placements(p,original).pairs,body.plan);
        // A later meeting must never rewrite the baseline of this comparison.
        if(prior){
          const earlier=JSON.parse(prior.definition).playback?.earlier;
          if(earlier)playback.earlier=earlier;
        }else{
          const earlier=details(p,parent).threads.find(row=>row.sameMoments&&row.tasks.some(t=>t.contribution));
          if(earlier)playback.earlier={mission:earlier.mission,stamps:earlier.tasks.filter(t=>t.contribution).map(draftStamp)};
        }
        plan={...original.plan,playback};
        check(draft(plan).question.length<=specialistMessageLimit,'Shorten the question or choose a shorter excerpt.');
      }else if(body.plan?.key==='follow-meeting'){
        check(!Object.hasOwn(body,'stage'),'Save a follow-up outside the production lineup.');
        plan=followMeeting(p,parent,body.plan,prior);
      }else if(body.plan?.key==='department-call'){
        fields(body.plan,'key','brief','departments','target');
        check(!Object.hasOwn(body,'stage'),'Open a separate meeting before the next step.');
        plan=inviteDepartments(body.plan,project(p).media);
        check(draft(plan).question.length<=specialistMessageLimit,'Shorten the question for this meeting.');
      }else if(body.plan?.key==='review-inputs'){
        check(!Object.hasOwn(body,'stage')&&!cinema&&!joining,'Save the comparison outside the lineup.');
        plan=reviewInputs(p,parent,body.plan,prior);
      }else if(body.plan?.key==='decisions'){
        fields(body.plan,'key','values');
        check(parent!==null,'Choose a workflow for these decisions.');
        const priorPlan=open(p,parent).plan;
        check(!['review','compare','edit'].includes(priorPlan.need?.type),'Edit a copy of this question to change its fixed inputs.');
        plan=protectFields(priorPlan,body.plan.values);
        check(draft(plan).question.length<=specialistMessageLimit,'Shorten a decision to fit the shared message.');
      }else if(body.plan?.key==='sequence'){
        fields(body.plan,'key','passes');
        check(parent!==null,'Open the workflow before choosing connections.');
        plan=sequencePlan(open(p,parent).plan,body.plan.passes);
      }else plan=definition(hasInputs?rest:body.plan);
      if(cinema){
        const {passes,fixedChoices,...binding}=cinema;
        plan=sequencePlan({...plan,...binding},passes);
        if(plan.castPiece)check(auditionPiece(db,p,plan.castPiece)===plan.castPiece,'Reopen casting on the current plan.');
        if(plan.castGuide){
          checkStory(db,p,plan.castGuide);
          check(draft(plan).question.length<=specialistMessageLimit,'Shorten your direction to fit the selected note.');
        }
        if(fixedChoices?.length){
          plan=protectFields(plan,fixedChoices);
          check(draft(plan).question.length<=specialistMessageLimit,'Shorten the direction to fit the team message.');
        }
      }
      if(plan.teach)check(!Object.hasOwn(body,'stage'),'Save this lesson outside the production lineup.');
      if(Object.hasOwn(body,'stage')){
        const assigned=staff.options(p,body.stage?.id);
        const response=lineups.response(p,body.stage?.id,body.stage?.position);
        check(response?plan.need?.type===response:samePair(assigned,plan.need),response?
          'Keep the selected response for this step. Save a new lineup to change it.':assigned?'Keep both original options here. Restaff a copy to change them.':
          'Save this question outside the production lineup.');
      }
      if(hasInputs){
        check(parent!==null,'Choose a previous workflow.');
        // Retried saves must work even when a newer mission has pushed
        // this task out of the live list. The request and parent still bind.
        const choices=prior?JSON.parse(prior.definition).inputs??[]:Array.isArray(joining)?joining:joining?
          replies(p,body.stage.id).groups.flatMap(group=>group.parts):availableParts(p,parent,take);
        plan.inputs=selectedParts(choices,take);
        if(joining===true)check(plan.inputs[0].source?.workflow===parent&&
          plan.inputs.every(row=>row.source?.lineup===body.stage.id&&row.source.position<body.stage.position),
          'A source moved. Check the handoffs.',409);
        check(draft(plan).question.length<=specialistMessageLimit,'Remove a field or shorten the request to fit one Canvas message.');
      }
      delete plan.collection;
      if(plan.correction?.omit)check(!plan.locks?.some(row=>offBrief(row.value,plan.correction.omit)),
        'A fixed choice uses an excluded phrase. Keep your fixed choice or change it first.');
      if(prior){
        const payload=JSON.stringify(plan);
        check(prior.parent===parent&&prior.definition===payload,'This save was already used. Reopen your saved workflow.',409);
        const earlier=open(p,prior.id);
        link(p,body,earlier,true);
        return earlier;
      }
      return insert(p,request,parent,plan,body);
    });
  }
  function insert(p,request,parent,plan,body,fromEditor=false){
    const inheritedEdit=plan.need?.type==='edit'&&['correct','review-inputs'].includes(body.plan?.key);
    if(plan.need?.type==='edit')check(fromEditor||inheritedEdit,'Start an editor proposal from your original controls.');
    const payload=JSON.stringify(plan);
    const version=db.prepare('SELECT coalesce(max(version),0)+1 AS n FROM crew_workflow WHERE project_id=?').get(p).n;
    const id=randomUUID();
    db.prepare('INSERT INTO crew_workflow VALUES (?,?,?,?,?,?,?)')
      .run(id,p,version,request,parent,payload,new Date().toISOString());
    const saved=open(p,id);
    link(p,body,saved,false);
    if(inheritedEdit)edits.inherit(p,saved);
    return saved;
  }

  function replies(p,id){
    return lineupReplies(lineups.open(p,id),work=>details(p,work));
  }
  function sheetBrief(p,workflow,id){
    check(uuid(workflow)&&uuid(id));
    const row=db.prepare(`SELECT id,workflow,version,snapshot FROM workflow_output
      WHERE project_id=? AND workflow=? AND id=? AND kind='sheet'`).get(p,workflow,id);
    check(row,'Choose a production sheet from this project.',404);
    return sheetReplies(row,lineups.locate(p,workflow));
  }
  function combine(p,body){
    return write(()=>{
      const {media}=project(p);
      const fromSheet=body&&Object.hasOwn(body,'sheet');
      fields(body,'request','to','brief','take',...(fromSheet?['workflow','sheet','directions']:['lineup']));
      const {request,lineup,to,take,workflow,sheet,directions}=body;
      check(uuid(request)&&typeof to==='string'&&Array.isArray(take)&&take.every(k=>typeof k==='string'));
      if(fromSheet)check(uuid(sheet)&&uuid(workflow)&&Array.isArray(directions)&&
        new Set(directions).size===directions.length&&directions.every(k=>take.includes(k)));
      else check(uuid(lineup));
      const brief=clean(body.brief,'New request',briefLimit);
      const signature=fingerprint(fromSheet?[workflow,sheet,directions,to,brief,take]:[lineup,to,brief,take]);
      const prior=db.prepare('SELECT id,definition FROM crew_workflow WHERE project_id=? AND request=?').get(p,request);
      if(prior){
        check(JSON.parse(prior.definition).collection===signature,'This request was already saved. Reopen your workflow.',409);
        return open(p,prior.id);
      }
      const pool=fromSheet?sheetBrief(p,workflow,sheet):replies(p,lineup);
      const {inputs,key,parent,stage}=gather(pool,to,take);
      if(fromSheet)inputs.forEach((part,i)=>{if(directions.includes(take[i]))part.direction=true;});
      const response=stage&&lineups.response(p,stage.id,stage.position);
      const options=stage&&(staff.options(p,stage.id)??(response?{type:response}:undefined));
      const requestText=stage?stepBrief(brief,pool.lineup.rows[stage.position-1].direction):brief;
      check(requestText.length<=briefLimit,'Shorten the request to make space for this step’s direction.');
      const plan=definition(prepared(options?individualPlan(key.slice(1),requestText,false,options):standard(key,requestText,media)));
      plan.inputs=inputs;
      plan.collection=signature;
      check(draft(plan).question.length<=specialistMessageLimit,
        'The full assignment is too long. Remove a field or shorten your request.');
      return insert(p,request,parent,plan,{plan,stage});
    });
  }
  function decide(p,id,body){
    return write(()=>{
      fields(body,'base','state','result','revisionId');
      const {base,state,result,revisionId}=body;
      const item=open(p,id);
      check((item.latest?.id??null)===base,'This result has changed. Reopen the workflow before adding a decision.',409);
      check(['continue','changes','complete'].includes(state));
      if(revisionId!==null){
        check(uuid(revisionId));
        revision(p,revisionId);
      }
      db.prepare('INSERT INTO workflow_decision VALUES (?,?,?,?,?,?)')
        .run(randomUUID(),id,state,clean(result,'Result',1200),revisionId,new Date().toISOString());
      return open(p,id).latest;
    });
  }
  function history(p,before=null){
    check(before===null||Number.isSafeInteger(before)&&before>0);
    const items=db.prepare(`SELECT id,version,definition->>'$.title' AS title,definition->>'$.brief' AS brief,
      (SELECT d.state FROM workflow_decision d WHERE d.workflow=w.id ORDER BY d.rowid DESC LIMIT 1) AS state
      FROM crew_workflow w WHERE project_id=? AND version<? ORDER BY version DESC LIMIT 15`)
      .all(p,before??Number.MAX_SAFE_INTEGER);
    const last=items.at(-1)?.version;
    return {items,before:last>1?last:null};
  }
  // A meeting stays addressable after later notes fill the recent list.
  // Only dereference an older task when it belongs to this exact meeting.
  function availableParts(p,id,take){
    const current=details(p,id);
    const choices=sourceParts(current);
    // The Team profile can reach older jobs. A task lookup only locates its
    // mission. Re-open that mission inside this project and workflow and
    // recheck the exact contribution stamp in selectedParts before saving.
    if(!Array.isArray(take)||take.length>6)return choices;
    const seen=new Set(current.threads.map(row=>row.mission));
    const lookup=db.prepare(`SELECT d.mission_id AS turn FROM creative_discussion d
      JOIN mission_task t ON d.mission_id=t.mission_id
      WHERE d.project_id=? AND t.id=?`);
    for(const ref of take){
      if(typeof ref!=='string'||ref[36]!=='.')continue;
      const {turn}=lookup.get(p,ref.slice(0,36))??{};
      if(!turn||seen.has(turn))continue;
      seen.add(turn);
      const previous=details(p,id,turn);
      const thread=previous.threads.find(t=>t.mission===turn);
      if(thread)choices.push(...sourceParts(previous).filter(part=>part.mission===turn&&!part.sheet&&
        thread.tasks.some(t=>t.id===part.task&&t.contribution)));
    }
    return choices;
  }
  // Only inspect direct children of this exact conversation turn. The
  // newest matching mission is the reply. Never show a changed question,
  // unstructured provider output or jobs from an independent rerun.
  function conversationHistory(p,id,turn){
    const current=details(p,id,turn);
    if(!current.followups?.length)return current;
    const last=db.prepare(`SELECT d.mission_id AS mission FROM creative_discussion d
      JOIN mission m ON m.id=d.mission_id AND m.project_id=d.project_id
      WHERE d.project_id=? AND d.subject=? AND replace(m.goal,char(13)||char(10),char(10))=?
      ORDER BY d.rowid DESC LIMIT 1`);
    for(const follow of current.followups){
      const child=open(p,follow.id);
      const {plan}=child;
      if(child.revised||plan.discussion?.workflow!==id||plan.discussion?.turn!==turn)continue;
      if(plan.need)follow.question=child.latest?.state==='complete'?'closed':'open';
      const result=last.get(p,'workflow.'+follow.id,draft(plan).question);
      if(!result)continue;
      const thread=details(p,follow.id,result.mission).threads.find(row=>row.mission===result.mission);
      if(!thread)continue;
      const solo=plan.key==='solo';
      if(solo?(thread.tasks.length!==1||thread.tasks[0].role!==plan.jobs[0][0]):!thread.connected)continue;
      const speakers=solo?thread.tasks:thread.tasks.slice(1);
      const parts=sourceParts({entry:child,threads:[thread]});
      const answers=[];
      for(const task of speakers){
        if(task.state!=='completed'||!task.contribution)continue;
        const reply=parts.filter(part=>part.task===task.id&&part.mission===result.mission&&!part.sheet);
        const timing=timingRef(result.mission,task);
        if(reply.length)answers.push({task:task.id,name:findSpecialist(task.role).name,...(timing&&{timing}),
          fields:reply.map(({label,value})=>({label,value,check:approvalWording(value)}))});
      }
      const active=thread.state==='ready'&&!thread.tasks.some(t=>['failed','cancelled','interrupted','needs-evidence'].includes(t.state))&&
        thread.tasks.some(task=>!task.state||['starting','queued','running','sending'].includes(task.state));
      follow.reply={mission:result.mission,group:!solo,active,state:thread.state,count:speakers.length,answers};
    }
    return current;
  }

  function details(p,id,only=null){
    const entry=open(p,id);
    const subject='workflow.'+id;
    const threads=db.prepare(`SELECT d.mission_id AS mission,d.brief_id AS brief,m.title,m.state,d.subject,m.goal AS submitted
      FROM creative_discussion d LEFT JOIN mission m ON m.project_id=d.project_id AND m.id=d.mission_id
      WHERE d.project_id=? AND (? IS NULL OR d.mission_id=?) AND (d.subject=? OR d.subject GLOB ? OR d.subject GLOB ? OR (d.subject LIKE 'redraft.%' AND substr(d.subject,9,36) IN
        (SELECT mission FROM workflow_review WHERE project_id=? AND workflow=?)))
      ORDER BY d.rowid DESC LIMIT 12`).all(p,only,only,subject,subject+'.J[1-9]',subject+'.J1[0-6]',p,id);
    const tasks=db.prepare(`SELECT t.id,t.specialist,r.state,r.answer,
      t.input->>'$.specialistWork.roleId' AS role,
      t.input->'$.canvasQuestion.contribution.fixed' AS fixed,
      t.input->>'$.canvasQuestion.contribution.shape' AS shape,j.result,
      j.input->'$.specialistWork.delegatedTask.read' AS received,
      t.input->'$.canvasQuestion.routing' IS NOT NULL AS connected
      FROM mission_task t LEFT JOIN mission_run r ON r.task_id=t.id
      LEFT JOIN local_job j ON j.task_id=t.id AND j.id=r.delivery_id AND j.provider='ollama'
        AND j.status='completed' AND j.answer=r.answer
      WHERE t.mission_id=? ORDER BY t.position`);
    // Only the private detail view compares replies. Never append earlier
    // text to a task, a team handoff, the next question or a saved plan.
    const note=!only&&entry.plan.correction;
    let comparison,prior,expected;
    if(note?.task){
      const source=db.prepare('SELECT 1 FROM creative_discussion WHERE project_id=? AND mission_id=?').get(p,note.mission);
      const raw=source&&tasks.all(note.mission).find(t=>t.id===note.task&&t.role===note.role);
      const candidate=raw&&readContribution(raw);
      if(candidate&&draftStamp({...raw,contribution:candidate})===note.stamp){
        prior=candidate;
        expected=new Map([[subject,draft(entry.plan).question]]);
        const pos=entry.plan.jobs.findIndex(([role])=>role===note.role);
        if(pos>=0&&entry.plan.key!=='solo'){
          const slot='J'+(pos+1);
          expected.set(subject+'.'+slot,draft(assignment(entry.plan,slot)).question);
        }
      }else comparison={unavailable:true};
    }
    for(const row of threads){
      const revision=row.subject.startsWith('redraft.')?returnSource(db,p,row.subject.slice('redraft.'.length)):null;
      if(revision)row.revision=revision.review;
      const verify=entry.plan.sequence&&row.subject===subject&&row.mission&&
        row.submitted?.replaceAll('\r\n','\n')===draft(entry.plan).question;
      const matches=prior&&!comparison&&expected.has(row.subject)&&
        row.submitted?.replaceAll('\r\n','\n')===expected.get(row.subject);
      if(['compare','edit'].includes(entry.plan.need?.type)&&row.subject===subject&&row.mission&&
        row.submitted?.replaceAll('\r\n','\n')===draft(entry.plan).question)row.sameOptions=true;
      if(entry.plan.key==='edit-round'&&row.mission&&row.subject.startsWith(subject+'.J')){
        const one=assignment(entry.plan,row.subject.slice(subject.length+1));
        if(row.submitted?.replaceAll('\r\n','\n')===draft(one).question)row.sameOptions=true;
      }
      if(verify&&entry.plan.key==='intercut')row.sameMoments=true;
      delete row.subject;
      delete row.submitted;
      const rows=row.mission?tasks.all(row.mission):[];
      row.tasks=rows.map(task=>{
        const {result,shape,fixed,connected,received,...item}=task;
        const contribution=readContribution(task);
        if(matches&&task.role===note.role&&contribution?.shape===prior.shape)
          comparison={prior,current:contribution,mission:row.mission,task:task.id};
        const compare=revision&&revision.role===task.role&&revision.shape===contribution?.shape;
        return {...item,contribution,...(compare&&{revision})};
      });
      if(verify&&rows.slice(1).every(r=>r.connected))row.connected=confirmedOrder(entry,row,rows[0]?.result);
      if(row.connected)for(const [i,task] of row.tasks.entries()){
        const sources=inputsFor(entry.plan.sequence,row.tasks,i,rows[i].received);
        if(sources)task.sources=sources;
      }
    }
    const decisions=db.prepare(`SELECT d.state,d.result,d.created_at,d.revision,r.label FROM workflow_decision d
      LEFT JOIN revision r ON r.id=d.revision WHERE d.workflow=? ORDER BY d.rowid DESC LIMIT 20`).all(id);
    const children=db.prepare(`SELECT id,version,definition->>'$.title' AS title FROM crew_workflow
      WHERE project_id=? AND parent=? ORDER BY version DESC LIMIT 12`).all(p,id);
    const revisions=db.prepare('SELECT id,label FROM revision WHERE project_id=? ORDER BY rowid DESC LIMIT 40').all(p);
    const followups=only&&entry.plan.sequence?db.prepare(`SELECT id,version,definition->>'$.title' AS title,
      definition->>'$.brief' AS brief FROM crew_workflow WHERE project_id=? AND parent=?
      AND definition->>'$.discussion.turn'=? ORDER BY version DESC LIMIT 6`).all(p,id,only):null;
    const basis=draft({...entry.plan,correction:null});
    const capacity=Math.max(0,specialistMessageLimit-basis.question.length-prefix.length-1);
    const space=Math.min(correctionLimit,capacity);
    return {entry,threads,decisions,children,revisions,...(comparison&&{comparison}),correctable:{space,capacity,shared:basis.parts.shared},...(followups&&{followups}),room:specialistMessageLimit-draft({...entry.plan,locks:[]}).question.length};
  }
  function lessons(p,before=null){
    check(before===null||Number.isSafeInteger(before)&&before>0);
    const rows=db.prepare(`SELECT id,version FROM crew_workflow WHERE project_id=? AND version<?
      AND definition->>'$.key'='solo' AND definition->>'$.teach'=1 ORDER BY version DESC LIMIT 9`)
      .all(p,before??Number.MAX_SAFE_INTEGER);
    const items=rows.slice(0,8).map(({id,version})=>{
      const {entry:{plan},threads}=details(p,id);
      const role=plan.jobs[0][0];
      const answer=threads.flatMap(thread=>thread.tasks)
        .find(t=>t.role===role&&t.contribution?.shape==='lesson');
      // Reuse the validated contribution. Never include a mission record,
      // raw model transcript, private decision or evidence attachment.
      const steps=answer?lessonFields.map(([key,label])=>[label,answer.contribution.fields[key]]):null;
      return {id,version,name:plan.title,brief:plan.brief,steps};
    });
    return {items,before:rows.length>8?items.at(-1).version:null};
  }
  const castingMission=db.prepare(`SELECT json_extract(w.definition,'$.castGuide') AS story
    FROM creative_discussion d JOIN crew_workflow w ON d.project_id=w.project_id AND substr(d.subject,10,36)=w.id
    WHERE d.project_id=? AND d.mission_id=? AND d.subject GLOB 'workflow.*'`);
  function checkCasting(p,mission){
    const source=castingMission.get(p,mission)?.story;
    if(source)checkStory(db,p,JSON.parse(source));
  }
  function checkDecisions(p,mission){
    checkCasting(p,mission);
    const row=db.prepare(`SELECT w.definition FROM creative_discussion d
      JOIN crew_workflow w ON d.project_id=w.project_id AND substr(d.subject,10,36)=w.id
      WHERE d.project_id=? AND d.mission_id=? AND d.subject GLOB 'workflow.*'
      AND w.definition->'$.directions' IS NOT NULL`).get(p,mission);
    if(row)check(!changed(db,p,JSON.parse(row.definition)),changeMessage,409);
  }
  const proposals=(p,before=null)=>projectProposals(db,p,before);
  const choices=studyChoices(db,{open,
    inspect:(p,id,editor)=>(editor==='rules'?rules:exposure).inspect(p,id),
    resolve:(p,source,editor,ref)=>ref.kind==='proposal'?
      edits.restore(p,source,editor,ref.id,ref.answer).reopen:comparisons.open(p,source,editor,ref.id,ref.answer)});
  const rules=ruleTrials(db,write,open,writePlan,choices);
  const exposure=exposureSheets(db,write,open,writePlan,choices);
  const comparisons=studyComparisons(db,write,{rules,exposure,staff,desk});
  const edits=studyEdits(db,write,{rules,exposure,open,details,lineups,individualPlan,draft,clean,uuid,
    insert:(p,request,parent,plan)=>insert(p,request,parent,plan,{plan},true)});
  const games=ruleGames(db,write,project,rules.inspect,insertRevision);
  const playtest=playReviews(db,write,games,open,writePlan,definition,draft);
  const fieldChecks=crewChecks(db,{write,check,clean,fields,uuid,replies,lineups,definition,insert});
  return {fieldChecks,playReviews:playtest,ruleGames:games,rules,exposure,comparisons,edits,choices,proposals,checkDecisions,checkCasting,save,joinTransfers,planLevel,planVisit,planCut,planStage,planReturn,planAudition,planPose,planCamera,planMovement,open,history,decide,details,lineups,staff,collaborations,desk,conversationHistory,replies,sheetBrief,combine,lessons};
}

// A J suffix refers to the original position in this immutable workflow.
function assignment(plan,position){
  if(position===undefined)return plan;
  const job=plan.jobs[Number(position.slice(1))-1];
  check(job&&plan.key!=='solo','Choose an assignment in this workflow.',404);
  const one={...plan,lead:null,title:findSpecialist(job[0]).name+' · '+plan.title,jobs:[job]};
  if(plan.key==='edit-round'){
    one.key='solo';
    one.locks=plan.locks.filter(field=>field.role===job[0]);
    one.need={...plan.need,menu:one.locks.find(field=>field.key==='menu').value};
    delete one.focus;
  }
  return one;
}

export const workflowReview={
  label:'Crew workflow',
  reference(db,p,ref){
    const [id,position]=ref.split('.');
    const row=db.prepare('SELECT version,definition FROM crew_workflow WHERE project_id=? AND id=?').get(p,id);
    if(row){
      const plan=JSON.parse(row.definition);
      if(position)assignment(plan,position);
      check(!changed(db,p,plan),changeMessage,409);
    }
    return row;
  },
  view(store,p,ref){
    const [id,position]=ref.split('.');
    const {plan:source,version,revised}=store.workflows.open(p,id);
    check(!revised,changeMessage,409);
    const plan=assignment(source,position);
    const {title,lead,goal,test}=plan;
    const review=draft(plan);
    const sequence=lead&&plan.sequence;
    const shapes=Object.fromEntries(plan.jobs.map(([role,job])=>[role,
      source.locks?.find(f=>f.role===role)?.shape??source.sequence?.find(s=>s.id===role)?.shape??expectedShape(plan.key,role,job)]));
    const steps=sequence?sequence.slice(1).map(row=>findSpecialist(row.id).name+' receives · '+incoming(row)):[];
    const nextJobs=plan.meeting?.jobs;
    const routes=nextJobs?.length&&review.crew.includes('main-studio-agent')&&!plan.locks?.some(f=>f.role==='main-studio-agent'&&f.key==='route');
    return {title,version,lead,...review,shapes,
      ...((plan.cut||['reframe','clue','capturemove','printmark','lookdev'].includes(plan.key)||plan.inputs?.length||['make','choice'].includes(plan.need?.type))&&plan.brief&&{creatorBrief:plan.brief,
        ...(plan.inputs?.length>1&&plan.inputs.every(part=>part.source&&(['pick','scope'].includes(part.field)||
          part.field==='basis'&&plan.inputs.some(item=>item.field==='pick'&&part.task&&item.task===part.task&&item.mission===part.mission)))&&{comparePicks:true}),
        ...(plan.correction&&{creatorCorrection:prefix+plan.correction.text})}),
      ...(plan.correction?.omit&&{omit:plan.correction.omit}),...(routes&&{nextJobs}),...(sequence&&plan.meeting?.all&&{fullStudio:true}),...(plan.locks&&{locked:lockedValues(plan.locks)}),...(sequence&&{sequence}),...(plan.timing&&{timing:plan.timing}),...(plan.pace&&{pace:plan.pace}),
      link:'/workspace/'+id,reopen:'Return to this workflow',
      assembly:[goal,...(routes?['Main can recommend one of these makers for the next step.',
        ...nextJobs.map(([id,task])=>findSpecialist(id).name+' · '+task)]:[]),...sharedInstructions(plan),[lead,...review.crew].filter(Boolean).map(r=>findSpecialist(r).name).join(' → '),...steps,test],
      disclosure:(plan.playback?'All recipients see the verdict, your question and any selected words alongside the brief. ':'')+(plan.correction?.omit?'The wording check applies to structured specialist drafts on this unchanged request. It excludes lead directions, ordinary chat and edited messages. ':'')+(plan.correction?'All recipients see your correction. The linked reply stays private. ':'')+(plan.directions?'All recipients see the chosen project decisions and outcomes. Reasons stay private. ':'')+(plan.locks?'All recipients see the creator’s fixed fields. Keep this message to preserve them. ':'')+(sequence?'The lead sees the complete request. In order, the team shares only the listed draft fields alongside the brief and lead assignments. A reply can repeat earlier details. Separate replies omit these connections. Review every recipient and model.':
        plan.inputs?'The selected proposal fields are shared with every recipient. Check the message before sending. Unselected replies and private decisions stay here.':
        plan.key==='edit-round'?'Each person gets the same goal, controls and choices. Replies are independent. Check each recipient and model before sending.':
        !lead?'This draft includes the request, shared instructions and one assignment. Earlier replies and private decisions stay in the workflow. Check the recipient and model before sending.':
        'Check the request and assignments before sending. Ordered handoffs share the whole message. Private results, linked revisions and earlier workflows stay here.')};
  }
};
