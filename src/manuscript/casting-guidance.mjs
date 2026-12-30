import {StudioError} from '../studio-fields.mjs';
import {auditionChoices,media} from './continuity.mjs';

const moved=()=>new StudioError('This story note or its production changed. Reopen the audition to choose current guidance.',409);

// When the audition began in Production, a creator may explicitly open
// a sibling's shared or screen guidance. A direct take is local only.
export function storySources(db,p,piece){
  const options=[{id:p,label:'This project'}];
  if(piece===null)return options;
  const owner=db.prepare(`SELECT v.project_id AS owner,v.id AS plan FROM production_output o
    JOIN production_plan v ON v.id=o.plan_id
    LEFT JOIN production_project c ON c.lineage=o.lineage
    WHERE o.id=? AND COALESCE(c.project_id,v.project_id)=?
      AND v.version=(SELECT max(version) FROM production_plan WHERE project_id=v.project_id)`).get(piece,p);
  if(!owner)throw moved();
  if(owner.owner!==p)options.push({id:owner.owner,label:'Original project'});
  const others=db.prepare(`SELECT c.project_id AS id,json_extract(o.spec,'$.name') AS label
    FROM production_output o JOIN production_project c ON c.lineage=o.lineage
    WHERE o.plan_id=? AND c.project_id<>? ORDER BY o.position`).all(owner.plan,p);
  return options.concat(others);
}

// Offer a fresh audition on the surviving piece. Never repoint the
// earlier assignment itself, even if both projects stayed together.
export function auditionPiece(db,p,piece){
  if(!piece)return null;
  const row=db.prepare(`SELECT current.id FROM production_output prior
    JOIN production_plan v ON v.id=prior.plan_id
    JOIN production_plan active ON active.project_id=v.project_id
    JOIN production_output current ON current.plan_id=active.id AND current.lineage=prior.lineage
    LEFT JOIN production_project c ON c.lineage=current.lineage
    WHERE prior.id=? AND COALESCE(c.project_id,active.project_id)=?
    AND active.version=(SELECT max(version) FROM production_plan WHERE project_id=v.project_id)`).get(piece,p);
  return row?.id??null;
}

export function storyChoices(db,p,piece,from){
  if(!storySources(db,p,piece).some(row=>row.id===from))throw moved();
  return auditionChoices(db,from);
}

export function mediaForAudition(direction){
  if(direction==='game')return ['game','all'];
  if(direction==='return')return ['all'];
  if(['reaction','distance','drawn'].includes(direction))return ['film','all'];
  return ['game','film','all'];
}

export function selectedStory(db,p,{piece,from,pick,direction}){
  const note=storyChoices(db,p,piece,from).find(row=>row.pick===pick);
  if(!note)throw moved();

  const allowed=mediaForAudition(direction);
  if(!allowed.includes(note.medium))throw new StudioError('Choose guidance for this direction or use a Shared note.');
  const {id,version,medium,topic,guidance}=note;
  // A separate local performance never inherits ownership of this note.
  // The private title, chapter and author commentary do not enter the brief.
  return {piece,from,pick,direction,id,version,medium,topic,guidance};
}

export function checkStory(db,p,ref){
  if(ref){
    const original=selectedStory(db,p,ref);
    if(Object.keys(original).some(key=>ref[key]!==original[key]))throw moved();
  }
}

export function staleStory(db,p,ref){
  try{checkStory(db,p,ref);return false;}
  catch(error){if(error instanceof StudioError)return true;throw error;}
}

export function storyLine(ref){
  return 'Author guidance · '+media[ref.medium]+' · '+ref.topic+' · '+ref.guidance;
}
