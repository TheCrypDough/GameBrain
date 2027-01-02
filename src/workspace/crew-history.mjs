import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {roleAliases} from '../crew-vocabulary.mjs';
import {roleSearch} from '../crew-search.mjs';

const terms=new Map();
function roleLabel(key){
  if(!terms.has(key)){
    const role=findSpecialist(key.slice(1));
    if(!role)return '';
    terms.set(key,role.name+' '+roleAliases(role));
  }
  return terms.get(key);
}

// The first lineup number is stable across backup and restore. Keep private
// briefs and the contents of replies out of both the search and the results.
export function crewHistory(db,project){
  const saved=db.prepare(`SELECT c.id,c.title,l.version,l.created_at FROM crew_lineup l
    JOIN crew_call_department first ON first.lineup=l.id AND first.position=1
    JOIN crew_call c ON c.id=first.call AND c.project_id=l.project_id
    WHERE l.project_id=? AND l.version<? ORDER BY l.version DESC`);
  const members=db.prepare(`SELECT d.department,l.steps FROM crew_call_department d JOIN crew_lineup l ON l.id=d.lineup
    WHERE d.call=? AND l.project_id=? ORDER BY d.position`);
  return function browse(p,input){
    project(p);
    const includeRoles=input?.kind==='crew-rosters';
    if((!includeRoles&&input?.kind!=='crew-history')||Object.keys(input).sort().join(' ')!=='before kind query'||
      typeof input.query!=='string'||input.query.length>100||!input.query.isWellFormed()||
      input.before!==null&&(!Number.isSafeInteger(input.before)||input.before<1))
      throw new StudioError('Check your saved crew search.');
    const result=[],needle=input.query.trim(),test=roleSearch(needle);
    for(const {id,title,version,created_at} of saved.iterate(p,input.before??Number.MAX_SAFE_INTEGER)){
      const parts=members.all(id,p);
      const teams=parts.map(g=>g.department);
      const roles=parts.flatMap(g=>JSON.parse(g.steps));
      if(needle&&!test([title,...teams,...roles.map(roleLabel)].join(' ')))continue;
      if(result.length===12)return {items:result,before:result.at(-1).version};
      const date=created_at.slice(0,10);
      result.push(includeRoles?{title,version,date,people:roles.map(step=>step.slice(1))}:{id,title,version,size:roles.length,teams,date});
    }
    return {items:result,before:null};
  };
}
