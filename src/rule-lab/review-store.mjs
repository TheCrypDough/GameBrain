import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {suggestConnections,suggestedPasses} from '../workspace/connections/suggest.mjs';
import {genreTeams} from '../workspace/genre-teams.mjs';
import {inLineup} from '../workspace/lineup-transaction.mjs';
import {decisionFields,instruction,triples} from '../workspace/decisions.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {replayEvidence} from './evidence.mjs';
import {briefLimit} from '../workspace/suggest.mjs';
import {player} from './play.mjs';
import {summary} from './summary.mjs';

export const playReviewSchema=`
  CREATE TABLE IF NOT EXISTS rule_review(
    assignment TEXT PRIMARY KEY REFERENCES crew_workflow(id),
    source TEXT NOT NULL REFERENCES rule_trial(workflow),
    edition INTEGER NOT NULL CHECK(edition=1),
    recipient TEXT NOT NULL,
    question TEXT NOT NULL,
    events TEXT NOT NULL CHECK(json_valid(events))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS rule_review_source ON rule_review(source);
  PRAGMA user_version=221;
`;

const people=['playability-specialist','debugging-specialist','test-engineer','accessibility-qa-specialist',
  'onboarding-designer','controls-designer','gameplay-systems-engineer','independent-evidence-reviewer'];
function receivers(key){
  const solo=[genreTeams.find(t=>t.key===key).role,...people].map(role=>({id:role,label:findSpecialist(role).name}));
  const groups=[key,'debug','teach'].map(id=>{
    const {title,lead,jobs}=workflows.get(id);
    return {id,label:title,crew:[lead,...jobs.map(row=>row[0])].map(role=>findSpecialist(role).name),
      chain:suggestConnections(workflows.get(id)).map(r=>({name:r.name,from:r.read.map(t=>t.name+' · '+t.label)}))};
  });
  return [...solo,...groups];
}
function requestFor(offer,brief){
  if(!offer.crew)return {key:'solo',role:offer.id,brief};
  const team=workflows.get(offer.id),{key,lead,jobs,goal,test}=team;
  return {key,lead,jobs,goal,test,brief,passes:suggestedPasses(suggestConnections(team))};
}

function requireValue(condition,message='Choose a saved playtest and recipient.',status=400){
  if(!condition)throw new StudioError(message,status);
}
function validated(game,events,question){
  try{
    const state=player(game)(events);
    return summary(game,state,events,question,briefLimit);
  }catch(error){throw new StudioError(error.message);}
}

export function playReviews(db,write,games,open,keep,definition,draft){
  function withSlots(chosen,key){
    const plan=definition(requestFor(chosen,'*'));
    const slots=decisionFields(plan).flatMap(seat=>seat.fields.map(([field,label,max])=>({
      id:seat.id,name:seat.name,field,label,max,cost:1+instruction({value:'',author:seat.name,label}).length
    })));
    const capacity=specialistMessageLimit-draft(plan).question.length+1;
    return {...chosen,designer:genreTeams.find(t=>t.key===key).role,slots,capacity};
  }
  const read=db.prepare('SELECT * FROM rule_review WHERE assignment=?');
  const byRequest=db.prepare('SELECT id FROM crew_workflow WHERE project_id=? AND request=?');
  const recent=db.prepare(`SELECT assignment, recipient, version, json_array_length(events) AS count
    FROM rule_review JOIN crew_workflow ON id=assignment
    WHERE source=? AND project_id=? ORDER BY version DESC LIMIT 6`);
  function offer(p,source){
    const take=games.open(p,source);
    return {...take,options:receivers(take.game.key).map(o=>withSlots(o,take.game.key)),briefLimit,recent:recent.all(source,p)};
  }
  function assign(p,source,body){
    requireValue(body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).length===6&&Array.isArray(body.fixed)&&
      ['request','events','question','recipient','brief'].every(key=>Object.hasOwn(body,key))&&
      typeof body.request==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(body.request));
    const {request,events,question,recipient,brief,fixed}=body;
    return inLineup(db,write,token=>{
      const {game}=games.open(p,source);
      const chosen=receivers(game.key).find(o=>o.id===recipient);
      requireValue(chosen);
      const checked=validated(game,events,question);
      requireValue(checked.brief===brief,'The moves or question changed. Review the briefing again.',409);
      const moves=JSON.stringify(events);
      if(fixed.length){
        const actual=replayEvidence(game,player(game)(events),events,withSlots(chosen,game.key),brief);
        requireValue(JSON.stringify(actual)===JSON.stringify(fixed),'The fixed words changed. Check the briefing again.',409);
      }
      const existing=byRequest.get(p,request);
      if(existing){
        const r=read.get(existing.id);
        requireValue(r&&r.source===source&&r.recipient===recipient&&r.question===question&&r.events===moves&&
          JSON.stringify(triples(open(p,existing.id).plan.locks??[]))===JSON.stringify(fixed),
          'This save belongs to a different assignment. Reopen the playtest.',409);
        return {request,id:existing.id};
      }
      const plan=requestFor(chosen,brief);
      if(fixed.length)plan.keep=fixed;
      const row=keep(p,{plan,request,parent:source},token);
      db.prepare('INSERT INTO rule_review(assignment,source,edition,recipient,question,events) VALUES(?,?,1,?,?,?)')
        .run(row.id,source,recipient,question,moves);
      return {request,id:row.id};
    });
  }
  function inspect(p,id){
    const entry=open(p,id),review=read.get(id);
    requireValue(review&&entry.parent===review.source,'Open the original playtest assignment.',404);
    const {game,version}=games.open(p,review.source),events=JSON.parse(review.events);
    const proof=validated(game,events,review.question);
    requireValue(proof.brief===entry.plan.brief,'This replay needs its original rules. Your saved briefing is unchanged.',409);
    return {id,version:entry.version,source:review.source,original:version,game,events,brief:entry.plan.brief};
  }
  return {offer,assign,inspect,has:id=>!!read.get(id)};
}
