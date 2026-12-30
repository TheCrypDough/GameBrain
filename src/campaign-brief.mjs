import {required,StudioError} from './studio-fields.mjs';

export const campaignLimits={audience:360,positioning:600,goal:360};
export function campaignText(input){
  return {
    audience:required(input.audience,'Audience',campaignLimits.audience),
    positioning:required(input.positioning,'Positioning',campaignLimits.positioning),
    goal:required(input.goal,'Campaign goal',campaignLimits.goal)
  };
}

export function currentCampaign(db,p){
  return db.prepare('SELECT audience,positioning,goal,version FROM campaign_brief WHERE project_id=?').get(p);
}

// Call inside the project's existing write transaction, including when
// recording the private study and the prior state of the campaign.
export function replaceCampaign(db,p,version,fields){
  const previous=currentCampaign(db,p)??null;
  if(String(previous?.version??0)!==version)throw new StudioError('The campaign brief changed. Reopen it before continuing.',409);
  const {audience,positioning,goal}=campaignText(fields);
  db.prepare(`
    INSERT INTO campaign_brief (project_id, audience, positioning, goal, version) VALUES (?, ?, ?, ?, 1)
    ON CONFLICT(project_id) DO UPDATE SET audience=excluded.audience,positioning=excluded.positioning,
      goal=excluded.goal,version=campaign_brief.version+1
  `).run(p,audience,positioning,goal);
  return previous;
}
