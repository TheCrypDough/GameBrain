import {StudioError} from './studio-fields.mjs';
import {specialistTeams} from './specialist-roster.mjs';

// One invited craft sits alongside the six leads. Later production crews
// are chosen for the work at hand and never inherit this invitation.
const specialists=new Map(specialistTeams.flatMap(team=>team.specialists.map(role=>[role.id,role])));

export function pitchGuest(id){
  if(id===undefined||id===null||id==='')return null;
  const role=specialists.get(id);
  if(!role)throw new StudioError('Choose one specialist from the Studio departments.');
  return role;
}

export const guestSchema=`
  CREATE TABLE IF NOT EXISTS idea_guest (
    project_id TEXT PRIMARY KEY REFERENCES studio_idea(project_id),
    role_id TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version=169;
`;

export const guestTask=role=>role.focus+' Offer one concrete detail from your craft. Tell the leads what it changes for the audience and how to test it. Treat it as a proposal.';

export function guestChoice(db,projectId,role){
  if(role)db.prepare(`INSERT INTO idea_guest VALUES (?,?) ON CONFLICT(project_id)
    DO UPDATE SET role_id=excluded.role_id`).run(projectId,role.id);
  else db.prepare('DELETE FROM idea_guest WHERE project_id=?').run(projectId);
}
