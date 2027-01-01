import {createHash} from 'node:crypto';
import {creditKeys,pitchReview,pitchCredits,pitchPost,readCredits,saveCredits} from './audience-review.mjs';
import {StudioError} from '../studio-fields.mjs';
import {campaignLimits,currentCampaign,replaceCampaign} from '../campaign-brief.mjs';

export const productionAudienceSchema=`
  CREATE TABLE IF NOT EXISTS audience_study (
    id TEXT PRIMARY KEY,
    output_id TEXT NOT NULL REFERENCES production_output(id),
    lineage TEXT NOT NULL, version INTEGER NOT NULL,
    prior TEXT REFERENCES audience_study(id),
    source TEXT REFERENCES audience_study(id),
    audience TEXT NOT NULL, positioning TEXT NOT NULL, goal TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(lineage,version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS audience_handoff (
    project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL, study TEXT NOT NULL REFERENCES audience_study(id),
    previous TEXT,
    PRIMARY KEY(project_id,version)
  ) STRICT;
  PRAGMA user_version=249;
`;

const unknown=()=>{throw new StudioError('Choose an audience draft for this piece.',404)};
const stale=()=>{throw new StudioError('The plan, campaign or draft changed. Review it again before saving.',409)};
export function audiences(db,write,{row,id,latestId,shape,field,start,insertPlan}){
  function history(item){
    return db.prepare(`SELECT a.id,a.version,a.output_id,a.created_at,p.version AS planVersion
      FROM audience_study a JOIN production_output o ON o.id=a.output_id JOIN production_plan p ON p.id=o.plan_id
      WHERE a.lineage=? AND p.project_id=? AND o.lineage=? AND p.version<=?
      ORDER BY a.version DESC`).all(item.lineage,item.owner,item.lineage,item.version);
  }
  function find(item,key){
    const draft=db.prepare(`SELECT a.*,p.version AS planVersion FROM audience_study a
      JOIN production_output o ON o.id=a.output_id JOIN production_plan p ON p.id=o.plan_id
      WHERE a.id=? AND a.lineage=? AND o.lineage=? AND p.project_id=? AND p.version<=?`)
      .get(id(key),item.lineage,item.lineage,item.owner,item.version);
    if(!draft)unknown();
    return draft;
  }
  function handoff(p,version){
    return db.prepare('SELECT study,previous FROM audience_handoff WHERE project_id=? AND version=?').get(p,version);
  }
  function open(owner,output,chosen=null,thread=null){
    const item=row(owner,output),drafts=history(item);
    const head=drafts[0]??null;
    const key=chosen??(head?.output_id===output?head.id:null);
    const draft=key===null?null:find(item,key);
    if(thread!==null&&draft?.output_id!==output)unknown();
    const target=item.project??owner;
    const active=currentCampaign(db,target);
    const using=active&&handoff(target,active.version);
    return {drafts,head,draft,target,active,current:latestId(owner)===item.plan_id,
      post:draft?.output_id===output?pitchPost(db,owner,draft.id,thread):null,
      credits:draft?pitchCredits(db,owner,draft.id):[],
      attached:!!draft&&using?.study===draft.id,
      previous:using?.previous&&draft?.id===using.study?JSON.parse(using.previous):null};
  }
  // First audience may be the first thing the creator saves. Plan and
  // draft must be committed together, including on a retry after a lost reply.
  function opening(owner){
    const plan=start(owner);
    const stamp=createHash('sha256').update(JSON.stringify([owner,plan])).digest('hex');
    return {plan,stamp};
  }
  function first(owner,data){
    shape(data,['plan','stamp','piece','id','audience','positioning','goal']);
    const {plan,stamp,piece,...text}=data;
    return write(()=>{
      const current=latestId(owner);
      const initial=opening(owner);
      if(stamp!==initial.stamp||current&&current!==plan)stale();
      if(!/^(?:0|[1-9]\d?)$/u.test(piece)||!initial.plan.outputs[+piece])unknown();
      const saved=insertPlan(owner,{...initial.plan,id:plan,parent:null});
      const output=saved.outputs[+piece].id;
      if(current&&!db.prepare('SELECT 1 FROM audience_study WHERE id=? AND output_id=?').get(id(data.id),output))stale();
      const draft=insert(owner,output,{...text,prior:'',source:''});
      return {plan:saved.id,piece:output,draft};
    });
  }
  function save(owner,output,data){
    return write(()=>insert(owner,output,data));
  }
  function insert(owner,output,data){
    shape(data,['id','prior','source','audience','positioning','goal',...creditKeys]);
    const credits=readCredits(data,id);
    const key=id(data.id);
    const prior=data.prior===''?null:id(data.prior),source=data.source===''?null:id(data.source);
    const text=Object.fromEntries(Object.entries(campaignLimits).map(([key,max])=>[key,field(data[key],key,max)]));
    const item=row(owner,output);
    const existing=db.prepare('SELECT * FROM audience_study WHERE id=?').get(key);
    if(existing){
      if(existing.output_id!==output||existing.prior!==prior||existing.source!==source||
        Object.keys(text).some(k=>existing[k]!==text[k]))stale();
      const used=pitchCredits(db,owner,key);
      if(used.length!==credits.size||used.some(r=>credits.get(r.field)!==r.task))stale();
      return key;
    }
    if(latestId(owner)!==item.plan_id)stale();
    const head=history(item)[0];
    if((head?.id??null)!==prior)stale();
    if(source)find(item,source);
    db.prepare(`INSERT INTO audience_study
      (id,output_id,lineage,version,prior,source,audience,positioning,goal,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(key,output,item.lineage,(head?.version??0)+1,prior,source,
      text.audience,text.positioning,text.goal,new Date().toISOString());
    saveCredits(db,owner,key,source,credits,text);
    return key;
  }
  function use(owner,output,data){
    shape(data,['draft','head','target','version','action']);
    return write(()=>{
      const item=row(owner,output),target=item.project??owner;
      if(target!==data.target||latestId(owner)!==item.plan_id||history(item)[0]?.id!==data.head)stale();
      const draft=find(item,data.draft);
      if(data.action==='restore'){
        const prior=handoff(target,data.version);
        if(!prior?.previous||prior.study!==draft.id)stale();
        const earlier=JSON.parse(prior.previous);
        const outgoing=replaceCampaign(db,target,data.version,earlier);
        const restored=handoff(target,earlier.version);
        if(restored)db.prepare('INSERT INTO audience_handoff VALUES (?,?,?,?)')
          .run(target,outgoing.version+1,restored.study,restored.previous);
      }else if(data.action==='apply'){
        if(draft.output_id!==output)stale();
        const previous=replaceCampaign(db,target,data.version,draft);
        db.prepare('INSERT INTO audience_handoff VALUES (?,?,?,?)')
          .run(target,(previous?.version??0)+1,draft.id,previous?JSON.stringify(previous):null);
      }else throw new StudioError('Choose a campaign action.');
      return target;
    });
  }
  function recent(owner){
    return db.prepare(`SELECT o.id FROM production_output o JOIN audience_study a ON a.output_id=o.id
      WHERE o.plan_id=? ORDER BY a.rowid DESC LIMIT 1`).get(latestId(owner))?.id;
  }
  function origin(target){
    return db.prepare(`SELECT p.project_id AS owner,p.id AS plan,o.id AS piece,a.id,a.version
      FROM campaign_brief b JOIN audience_handoff h ON h.project_id=b.project_id AND h.version=b.version
      JOIN audience_study a ON a.id=h.study JOIN production_output o ON o.id=a.output_id
      JOIN production_plan p ON p.id=o.plan_id WHERE b.project_id=?`).get(target);
  }
  return {opening,first,recent,open,save,use,origin,review:(owner,key)=>pitchReview(db,owner,key)};
}
