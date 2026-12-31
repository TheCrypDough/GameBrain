import {recutPath} from '../assembly/recut-store.mjs';
import {positivePitch,formatHints,shotIntent} from './screen.mjs';

// A link beside the local suggestion is just a way into the editor.
// It is never part of the workflow plan, catalog, message or model input.
export function editShortcut(content,p,capabilities,brief,key){
  if(!capabilities.library||!['cut','grade','soundpost','clue'].includes(key)||!brief)return;
  const pitch=formatHints(positivePitch(brief)).toLowerCase();
  if(shotIntent(pitch)!==key)return;
  const words=pitch.replace(/[^a-z0-9]+/gu,' ');
  const plates=()=>capabilities.assembly?{label:'Assemble clips',path:'/content/assembly',
    hint:'Choose pinned videos, set in and out points, then watch the sequence.'}:
    {label:'Open Content Studio',path:'/content',hint:'Choose a saved cut or pin videos in the Library.'};
  if(key==='cut'&&/\b(?:assemble|rough cut|combine clips|stitch|from (?:my |the )?(?:clips|footage))\b/u.test(words)&&
    !/\b(?:reorder|shot order|recut)\b/u.test(words))return plates();
  const {active,shots,stamp}=content.shelf(p);
  if(!shots.length)return key==='clue'?{label:'Choose footage',path:'/content/details',hint:'Start with one pinned video.'}:plates();
  const path='/content/cuts/'+active.id;
  const pass='/content?cut='+active.id+'#current-cut';
  const title=active.title;
  const requested=words.match(/\b(?:shot|clip)\s+(\d+)\b/u);
  const shot=requested?Number(requested[1]):null;
  if(requested&&(shot<1||shot>shots.length))return {label:'Choose another cut',path:'/content#project-cuts',title,
    hint:'The most recent ready cut has '+shots.length+' '+(shots.length===1?'shot.':'shots.')+' Check the shot number.'};
  if(key==='cut'&&/\b(?:reorder|shot order|order of|recut|another order|change the opening)\b/u.test(words)){
    if(shots.length<2)return {label:'Add another shot',path,title,hint:'To try another order, use at least two shots.'};
    const aim=/\b(?:player (?:control|input)|control to|gameplay)\b/u.test(words)?'control':
      /\b(?:reaction|expression)\b/u.test(words)?'reaction':'reveal';
    if(aim==='control'&&shot===shots.length)return {label:'Choose another shot',path:pass,title,
      hint:'The last shot stays fixed when returning control to the player. Choose an earlier one to move.'};
    const {subject}=content.joins.recut.open(p,active.id,{aim,shot:requested?String(shot):undefined});
    return {label:'Try another order',path:recutPath(subject),title,
      hint:aim==='control'?'Keep the final shot fixed and compare what comes before it.':'Watch both openings before saving a separate cut.'};
  }
  if(key==='cut'&&shots.length>1&&/\b(?:trim|trims|timing|join|transition|rhythm)\b/u.test(words))
    return {label:'Shape the cuts',path:path+'/joins',title,hint:'Compare the last outgoing frame and the first incoming frame.'};
  const action={
    cut:['shot','Edit in Bloodshot','Watch the source trim, then check the first and last frame.'],
    grade:['color','Compare light and color','Pick the detail that should stay readable across the cut.'],
    soundpost:['sound','Balance the sound','Hear the original level and try an alternate mix.'],
    clue:['play','Make a playable choice','Choose the moment the audience can act on.']
  }[key];
  if(!capabilities.bloodshot)return {label:'Open the cut',path:pass,title,hint:'Select a shot or export the project for Bloodshot.'};
  const [purpose,label,hint]=action;
  const index=shot?shot-1:0;
  return {label,path:path+'/bloodshot#'+purpose+'-'+index+'-0-'+stamp,title,hint:'Shot '+(index+1)+' of '+shots.length+' · '+hint};
}
