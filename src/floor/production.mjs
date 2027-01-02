import {playChecks} from './coach.mjs';
import {genreTeams} from '../workspace/genre-teams.mjs';
import {openingReadiness} from '../worlds/previews.mjs';
import {shootPrompt} from './shoot.mjs';

// Work with just the latest save, on the private project page. Neither
// assignment text nor story details belong in the floor's activity stream.
export function producerPrompt(db,p,last,{storyboards,storyLab}){
  if(last?.desk==='crew_workflow')return gamePrompt(db,p,last);
  if(last?.desk==='story_preview')return openingPrompt(db,p,last,storyLab);
  return shootPrompt(db,p,storyboards,last);
}

function gamePrompt(db,p,{id,version}){
  const path='/workspace/'+encodeURIComponent(id);
  const row=db.prepare(`SELECT w.definition->>'$.key' AS kind,w.definition->>'$.jobs[0][0]' AS role,
    t.workflow IS NOT NULL AS rules,r.assignment IS NOT NULL AS replay
    FROM crew_workflow w LEFT JOIN rule_trial t ON t.workflow=w.id
    LEFT JOIN rule_review r ON r.assignment=w.id WHERE w.project_id=? AND w.id=?`).get(p,id);
  if(row.replay)return {
    title:'Revisit the move you held',
    note:'Assignment '+version+' · Step back once. Could the player tell what would happen next?',
    action:'Replay the move',path:path+'/play-replay',coach:'move_replay'
  };
  if(!row.rules)return;
  const team=genreTeams.find(t=>row.kind==='solo'?row.role===t.role:row.kind===t.key);
  if(!team)return;
  return {
    title:'Play your saved rules',
    note:playChecks[team.key]+' Hold a move to show your team.',
    action:'Play the challenge',path:path+'/play-rules',coach:'play_'+team.key,
    follow:[path+'/rules','Change rules']
  };
}

function openingPrompt(db,p,{id,version},lab){
  const row=db.prepare('SELECT choice,decision FROM story_preview WHERE project=? AND id=?').get(p,id);
  const {expired,stageWarning}=openingReadiness(lab,p,row);
  const playable=row.choice&&!expired&&!stageWarning;
  const key=encodeURIComponent(id);
  const start='Opening v'+version+' · ';
  return {
    title:playable?'Put the choice on stage':'Block the opening shot',
    note:start+(playable?'Try both actions after Skip. Can you still find the clue?':
      expired?'The choice needs a new approval. Try the camera without it.':
      stageWarning?'Try the camera on its own. Resume work to see what needs to change for the choice.':
      'Try the first image in 3D. What can the audience see before anyone speaks?'),
    action:playable?'Stage the choice':'Stage the opening',
    path:'/film-stage?'+(playable?'playScene':'firstShot')+'='+key,
    coach:playable?'staged_choice':'story_preview',
    follow:['/canvas?studioWork=staging.'+key,'Ask the art department']
  };
}
