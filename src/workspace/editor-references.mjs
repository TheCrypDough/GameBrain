import {StudioError} from '../studio-fields.mjs';
import {recentContributions,sheetReplies} from './collect.mjs';
import {sourceKey,passage,selectedParts} from './handoff.mjs';

// Only the editor's assignment and current earlier steps in the same
// saved lineup are candidates. A detached study keeps its own material.
export function editorReferences(db,{open,details,lineups}){
  const latest=db.prepare(`SELECT id,workflow,version FROM workflow_output
    WHERE project_id=? AND workflow=? AND kind='sheet' ORDER BY rowid DESC LIMIT 1`);
  const snapshot=db.prepare('SELECT snapshot FROM workflow_output WHERE project_id=? AND workflow=? AND id=?');
  const changed=()=>{throw new StudioError('A source changed. Reopen the edit request and choose current details.',409);};

  function sources(p,source){
    const location=lineups.locate(p,source);
    const current=location?.lineup.rows[location.position-1].work?.id===source;
    const candidates=current?location.lineup.rows.slice(0,location.position).reverse():
      [{work:{id:source,title:open(p,source).plan.title}}];
    const options=[];
    for(const {position,work} of candidates){
      if(!work)continue;
      const {id,title}=work;
      const sheet=latest.get(p,id);
      if(!sheet&&!work.mission&&(id!==source||!details(p,id).threads.some(t=>t.tasks.some(task=>task.contribution))))continue;
      if(open(p,id).revised)continue;
      const where=position?{lineup:location.lineup,position}:null;
      options.push({id,title,position,sheet,where});
    }
    return options;
  }
  function parts(p,{id,sheet,where}){
    const rows=[];
    if(sheet){
      const copy=sheetReplies({...sheet,...snapshot.get(p,id,sheet.id)},where);
      rows.push(...copy.groups.flatMap(g=>g.parts));
    }
    const source={workflow:id,...(where&&{lineup:where.lineup.id,position:where.position})};
    for(const group of recentContributions(details(p,id))){
      for(const part of group.fields)rows.push({...part,source});
    }
    return rows;
  }
  function list(p,source){
    return sources(p,source).map(({id,title,position,sheet})=>({id,title,position,version:sheet?.version}));
  }
  function preview(p,source,id){
    const option=sources(p,source).find(o=>o.id===id);
    if(!option)changed();
    return {id,fields:parts(p,option).map(part=>({
      ref:sourceKey(part),text:passage(part),version:part.sheet?.version
    }))};
  }
  function read(p,source,refs,prior){
    if(!Array.isArray(refs)||!refs.length||refs.length>6||!refs.every(row=>Array.isArray(row)&&
      row.length===2&&row.every(value=>typeof value==='string')))
      throw new StudioError('Choose one to six fields for the edit.');
    const keys=refs.map(([,ref])=>ref);
    // An identical retry reuses the saved excerpts even when the latest
    // reply or sheet has since moved on. It cannot change a saved request.
    let pool=prior?.inputs;
    if(!prior){
      const options=sources(p,source);
      pool=[];
      for(const id of new Set(refs.map(([id])=>id))){
        const option=options.find(o=>o.id===id);
        if(!option)changed();
        pool.push(...parts(p,option));
      }
    }
    const chosen=selectedParts(pool??[],keys);
    if(chosen.some((part,i)=>part.source?.workflow!==refs[i][0]))changed();
    return chosen;
  }
  return {list,preview,read};
}
