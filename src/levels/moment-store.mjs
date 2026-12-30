import {StudioError} from '../studio-fields.mjs';
import {fingerprint} from '../subscriptions/host.mjs';

// One exact discussion owns at most two added game revisions. All three
// comparisons can share them. A manual edit never replaces either trial.
export const matchups={both:['A','B'],first:['saved','A'],second:['saved','B']};
const check=ok=>{if(!ok)throw new StudioError('Reopen the saved placement discussion and try again.',409);};

function key(p,entry,mode){
  const hash=fingerprint(['intercut',p,entry.id,entry.plan.cut,mode]);
  return [hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join('-');
}

export function placementReader(db){

  const find=db.prepare(`SELECT c.*,json_extract(l.build,'$.cinematic.placement') AS a,
    json_extract(r.build,'$.cinematic.placement') AS b
    FROM revision_comparison c JOIN revision_web_build l ON l.revision_id=c.baseline_id
    JOIN revision_web_build r ON r.revision_id=c.candidate_id WHERE c.project_id=? AND c.id=?`);

  function read(p,entry){
    const cut=entry.plan.cut;
    check(entry.plan.key==='intercut'&&cut&&!cut.sceneSet);
    const versions={saved:cut.revision},pairs={};
    for(const [mode,moments] of Object.entries(matchups)){
      const id=key(p,entry,mode);
      const row=find.get(p,id);
      if(!row)continue;
      moments.forEach((moment,i)=>{
        const revision=i?row.candidate_id:row.baseline_id;
        if(moment!=='saved'){
          const at=JSON.parse(i?row.b:row.a);
          check(at?.workflow===entry.id&&at.moment===moment&&at.event===cut.options[moment].event&&at.trial===key(p,entry,moment));
        }
        check(!versions[moment]||versions[moment]===revision);
        versions[moment]=revision;
      });
      pairs[mode]={id,verdict:row.verdict,observations:row.observations};
    }
    return {versions,pairs};
  }

  return read;
}

export function placementComparisons(db,write,insertRevision){
  const named=db.prepare('SELECT 1 FROM revision WHERE project_id=? AND label=?');
  const read=placementReader(db);
  function save(p,entry,mode,prepared){
    return write(()=>{
      const {versions,pairs}=read(p,entry);
      check(Object.hasOwn(matchups,mode)&&!pairs[mode]);
      const {options}=entry.plan.cut;
      const [base,other]=matchups[mode];
      for(const moment of [base,other]){
        const build=prepared.get(moment);
        if(!build){check(versions[moment]);continue;}
        // A concurrent save must roll back these new files rather than
        // leaving unreferenced video folders on disk.
        check(!versions[moment]);
        const {event,label}=options[moment];
        const at=build.cinematic.placement;
        check(at?.workflow===entry.id&&at.moment===moment&&at.event===event);
        at.trial=key(p,entry,moment);
        const stem=(moment+' · '+label).slice(0,58).toWellFormed();
        let n=1,title=stem;
        while(named.get(p,title))
          title=stem+' · '+(++n);
        versions[moment]=insertRevision(p,{label:title,destination:'browser',
          notes:'Film placement '+moment+' · '+label+'. Watch and skip, then try the next move.'},null,null,build,null,{sceneParent:versions.saved});
      }
      const id=key(p,entry,mode);
      const prompt=base==='saved'?
        'Does adding a scene at “'+options[other].label+'” help the player understand what to do next?':
        'When should the scene play? A · '+options.A.label+' or B · '+options.B.label+'?';
      db.prepare(`INSERT INTO revision_comparison (id,project_id,baseline_id,candidate_id,criterion,created_at)
        VALUES (?,?,?,?,?,?)`).run(id,p,versions[base],versions[other],
          prompt+' Reach each moment. Watch and skip. Check the next action.',new Date().toISOString());
      return id;
    });
  }
  return {read,save};
}
