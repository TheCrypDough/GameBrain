import {randomUUID} from 'node:crypto';
import {specialistTeams,studioLeadership} from '../specialist-roster.mjs';
import {StudioError,required} from '../studio-fields.mjs';
import {briefLimit} from './suggest.mjs';
import {inLineup} from './lineup-transaction.mjs';
import {stepLimit} from './paths.mjs';
import {crewHistory} from './crew-history.mjs';

export const staffingSchema=`
  CREATE TABLE IF NOT EXISTS crew_call (
    id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES project(id),
    request TEXT NOT NULL,title TEXT NOT NULL,brief TEXT NOT NULL,
    reviews TEXT NOT NULL CHECK(json_valid(reviews)), UNIQUE(project_id,request)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS crew_call_department (
    lineup TEXT PRIMARY KEY REFERENCES crew_lineup(id),
    call TEXT NOT NULL REFERENCES crew_call(id),position INTEGER NOT NULL,
    department TEXT NOT NULL, UNIQUE(call,position)
  ) STRICT;
  PRAGMA user_version=210;
`;

export const departments=[
  {name:'Project leadership',people:studioLeadership},
  ...specialistTeams.map(({name,lead,specialists})=>({name,people:[lead,...specialists],lead:lead.id}))
];
const known=new Set(departments.flatMap(d=>d.people.map(r=>r.id)));
const groups=['judges','improvement'];
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);

function check(ok,code=400){
  if(!ok)throw new StudioError(code===404?'Open a crew from this project.':
    code===409?'This request was already saved. Check your crew before making another.':'Check the roles and brief for this crew.',code);
}
function words(value,label,max){
  const raw=required(value,label,max);
  check(raw.isWellFormed()&&!/[\p{Cc}]/u.test(raw.replace(/[\r\n\t]/gu,'')));
  return raw.replace(/\r\n?/gu,'\n');
}

// Only the selected IDs and an intentional brief cross the browser boundary.
// Build the lineups in roster order, no matter how a role was discovered.
function selection(body){
  check(body&&Object.keys(body).sort().join(' ')==='brief kind people request reviews title');
  const {request,people,reviews}=body;
  check(body.kind==='staff'&&uuid(request)&&Array.isArray(people)&&people.length>0&&
    new Set(people).size===people.length&&people.every(id=>known.has(id))&&
    Array.isArray(reviews)&&new Set(reviews).size===reviews.length&&reviews.every(id=>groups.includes(id)));
  const title=words(body.title,'Crew name',52),brief=words(body.brief,'Request',briefLimit);
  const parts=[];
  for(const {name,people:all} of departments){
    const chosen=all.filter(r=>people.includes(r.id)).map(r=>'@'+r.id);
    for(let i=0;i<chosen.length;i+=stepLimit){
      const department=chosen.length>stepLimit?name+' · '+(i/stepLimit+1):name;
      parts.push({department,steps:chosen.slice(i,i+stepLimit)});
    }
  }
  return {request,title,brief,parts,reviews:groups.filter(g=>reviews.includes(g))};
}

export function staffing(db,write,project,lineups){
  const latest=db.prepare('SELECT id,title FROM crew_call WHERE project_id=? ORDER BY rowid DESC LIMIT 5');
  const prior=db.prepare('SELECT id FROM crew_call WHERE project_id=? AND request=?');
  const head=db.prepare('SELECT title,brief,reviews FROM crew_call WHERE project_id=? AND id=?');
  const items=db.prepare(`SELECT d.department,l.id,l.steps FROM crew_call_department d
    JOIN crew_lineup l ON l.id=d.lineup WHERE d.call=? AND l.project_id=? ORDER BY d.position`);
  const parent=db.prepare(`SELECT c.id,c.title,c.reviews FROM crew_call c JOIN crew_call_department d ON d.call=c.id
    WHERE c.project_id=? AND d.lineup=?`);

  function open(p,id){
    check(uuid(id));
    const entry=head.get(p,id);
    check(entry,404);
    const parts=items.all(id,p).map(({department,id:lineup,steps})=>({department,id:lineup,steps:JSON.parse(steps)}));
    return {...entry,id,reviews:JSON.parse(entry.reviews),parts};
  }
  function save(p,body){
    const {request,title,brief,parts,reviews}=selection(body);
    return inLineup(db,write,token=>{
      project(p);
      const existing=prior.get(p,request);
      if(existing){
        const old=open(p,existing.id);
        check(old.title===title&&old.brief===brief&&JSON.stringify(old.reviews)===JSON.stringify(reviews)&&
          JSON.stringify(old.parts.map(({department,steps})=>({department,steps})))===JSON.stringify(parts),409);
        return existing.id;
      }
      const call=randomUUID();
      db.prepare('INSERT INTO crew_call VALUES (?,?,?,?,?,?)').run(call,p,request,title,brief,JSON.stringify(reviews));
      const bind=db.prepare('INSERT INTO crew_call_department VALUES (?,?,?,?)');
      for(const [i,{department,steps}] of parts.entries()){
        const lineup=lineups.save(p,{request:randomUUID(),title:title+' · '+department,
          piece:null,brief,kind:'custom',steps},token);
        bind.run(lineup,call,i+1,department);
      }
      return call;
    });
  }
  return {save,open,browse:crewHistory(db,project),latest:p=>latest.all(p),parent:(p,id)=>{
    const call=parent.get(p,id);
    return call&&{...call,reviews:JSON.parse(call.reviews)};
  }};
}
