import {movieObservation,movieReview} from './movie-note.mjs';
import {options} from '../skill-choices.mjs';
import {studies} from './craft.mjs';
import {reportedStudy} from './study.mjs';

// The model chooses an experiment. Studio supplies the readout. A playhead
// is neither a cut nor a measured impact nor the moment input resumes.
const checks=new Map([
  ['film-director',['Cover the dialogue and watch the hands.','Hide the hands and compare the change in posture.']],
  ['storyboard-artist',['Trace the occluding edge on both panels.','Reduce both panels to silhouettes and test the reveal.']],
  ['cinematographer',['Watch a locked shot first.','Follow only as far as the reveal requires.']],
  ['blender-camera-and-shots-specialist',['Mark the focus target in the static view.','Scrub the pull backward and watch the foreground edge.']],
  ['screenwriter',['Replace the explanation with an object changing hands.','Try an action the character starts and abandons.']],
  ['narrative-continuity-specialist',['Trace the clue from the viewer’s first sighting.','Start at the payoff after a skip and work backward.']],
  ['cutaway-and-sequence-planner',['Trim toward the first readable clue.','Extend the reaction by cutting back earlier.']],
  ['creative-director',['Compare the mood in two stills.','Watch both versions in motion with identical sound.']],
  ['editor',['Watch the opening join with the sound off.','Compare the opening join at speed with a slightly earlier cut.']],
  ['continuity-editor',['Check the prop position at the join.','Compare the travel direction of the gesture on both sides.']],
  ['cinematics-editorial-lead',['Mark the picture event and ask Sound to locate the onset independently.','Choose one audible event and ask Picture to mark its visible cause.']],
  ['compositor',['Follow the most distant corner through the turn.','Compare the last clear view before occlusion with the first one after.']],
  ['colorist',['Check a neutral patch through the pipeline.','Inspect the first highlight to lose detail.']],
  ['motion-graphics-designer',['Read the longest line out loud after it settles.','Play at phone size with the background moving.']],
  ['trailer-and-shorts-producer',['Cover the edges of the wide shot to preview a vertical crop.','Mute the vertical version and stop at the payoff.']],
  ['film-delivery-specialist',['Compare a decoded output frame with the master.','Play the same export on another device.']],
  ['animator',['Hide facial detail and watch the knees.','Play the release and recovery in isolation.']],
  ['facial-animator',['Hold the head still and compare two glance timings.','Cover the eyes and check what the head alone reveals.']],
  ['cartoon-performance-animator',['Try a longer windup before the extreme.','Pause at the recovery pose and read the silhouette.']],
  ['cel-animator',['Hold the drawing before the turn longer.','Move the breakdown toward the final pose.']],
  ['anime-episode-director',['Hold the camera still through the reveal.','Try a short move that ends as the subject acts.']],
  ['feature-animation-director',['Compare the shoulder angle across the decision.','Check which foot carries weight before the change.']],
  ['dialogue-performance-director',['Try the breath before the realization.','Hold the breath until the other person finishes.']],
  ['animation-checker',['Pin the planted foot to a background landmark.','Stabilize the background and isolate the first drift.']],
  ['lighting-artist',['Look at the contact shadow with a plain diffuse finish.','Remove the fill light briefly and check the silhouette.']],
  ['texture-and-materials-artist',['Check the mark against the outside contour.','Sweep a reflection over the mark at delivery size.']],
  ['3d-modeler',['Compare a sharp and rounded edge in the same close view.','Inspect the silhouette at the smallest delivery size.']],
  ['blender-build-specialist',['Compare against a known size in the camera view.','Place the shape on a floor and inspect the support point.']],
  ['photoreal-integration-supervisor',['Match shadow direction on a neutral proxy.','Compare dark edges in the plate and render at equal magnification.']],
  ['look-development-artist',['Judge separation in the shadows first.','Check the most saturated accent under the brighter light.']],
  ['rendering-and-shader-specialist',['Hold the material animation while the camera moves.','Keep the camera fixed and play the animated material.']],
  ['performance-qa-specialist',['Compare repeated warm runs at fixed resolution.','Check the slowest passage against the visible gain at delivery size.']],
  ['environment-simulation-lead',['Play the simulation from its initial state.','Restore an earlier state and compare the same contact.']],
  ['physics-engineer',['Compare movement per step to target thickness.','Overlay the solved contact and the displayed pose.']],
  ['water-simulation-specialist',['Follow the outgoing sheet into droplets.','Start with the wet mark and trace the returning drops.']],
  ['vfx-artist',['Watch the impact without debris.','Add sparks alone and check their direction.']],
  ['wind-systems-specialist',['Compare gust arrival at two landmarks.','Compare the recovery of heavy and light objects.']],
  ['foliage-physics-specialist',['Hold a reference against the trunk base.','Compare the delay at the tip of a distant branch.']],
  ['cloth-and-deformation-specialist',['Show the collision proxy during the turn.','Follow the attached seam until the first penetration.']],
  ['weather-systems-specialist',['Track the same landmark in both views.','Compare rainfall against a fixed world direction.']],
  ['supervising-sound-editor',['Watch silently and mark the contact first.','Listen without looking and mark the first sound that tells the story.']],
  ['sound-effects-designer',['Measure the lead from file start to the audible attack.','Mark the visible contact in a muted playback first.']],
  ['foley-artist',['Listen to the surface layer alone.','Rebuild the contact from touch, force and release.']],
  ['dialogue-editor',['Listen for the final consonant with the picture hidden.','Compare room tone on either side of the breath.']],
  ['lip-sync-timing-specialist',['Match a clear mouth closure to its release.','Compare a second closure near the end to catch drift.']],
  ['audio-mixer',['Listen to speech alone at matched level.','Bring back one competing layer and lower it briefly.']],
  ['score-composer',['Leave space before the turn.','Delay the entrance until the key word has cleared.']],
  ['spatial-audio-designer',['Turn the camera while the source stays still.','Take control and rotate the player toward the source.']],
  ['playable-film-assembly-specialist',['Watch to the end and try the first intended action.','Skip from the same starting state and try that action immediately.']],
  ['gameplay-designer',['Hide the prompt and look for a visual invitation.','Follow the first available input to its visible response.']],
  ['controls-designer',['Hold Skip through the return to play.','Release Skip before trying a fresh input.']],
  ['playability-specialist',['Observe the first move after an uninterrupted viewing.','Observe another player starting from a skip without hints.']],
  ['menu-and-hud-specialist',['Test the longest prompt over the busiest image.','Place captions and the prompt together on a narrow screen.']],
  ['accessibility-qa-specialist',['Watch muted and read the caption aloud.','Skip the scene and check how the player learns the cue.']],
  ['gameplay-animator',['Try a straight exit from the final pose.','Turn immediately and watch the planted foot.']],
  ['independent-evidence-reviewer',['Check the earliest disagreement on the named version.','Change one playback condition and attempt to disprove the explanation.']]
]);

function timing(role,question){
  const item=studies.get(role);
  if(!item||!checks.has(role))return;
  const prefix='Video edit study. ';
  if(question===prefix+item.question)return {note:'',item};
  if(question.startsWith(prefix+'Rendered B ')){
    const stage=movieReview(role);
    if(!stage||!question.endsWith(' '+stage.question))return;
    const observation=movieObservation(question.slice(prefix.length,-stage.question.length-1));
    return observation?{note:observation+'\n\n',item:stage}:undefined;
  }
  if(question.startsWith(prefix+'At ')&&question.includes('-column grid,')){
    const values=question.slice(prefix.length).split(' mean channel change ')[0].match(/\d+/gu);
    const last=/ mean channel change (\d+)\./u.exec(question)?.[1];
    if(values?.length!==10||!last)return;
    const line=reportedStudy('#bloodshot-p-'+[...values,last].join('-'));
    if(!line||question!==prefix+line+' '+item.question)return;
    return {note:'Reported comparison · '+line+' Both measurements use a scale from 0 to 255. A difference alone does not identify the cause.\n\n',item};
  }
  const cue=/ The preview check found a brightness change at frame (\d+) and a sound onset (?:in the same millisecond|(\d+) ms (later|earlier))\. These could be different events\./u.exec(question);
  const data=(cue?question.replace(cue[0],''):question).match(/\d+/gu)?.map(Number);
  if(!data||![3,6].includes(data.length))return;
  const cut=data.length===6;
  const key=cut?['c',...data]:['r',data[2],data[0],data[1]];
  const suffix=cue?'-q-'+cue[1]+'-'+(cue[3]==='earlier'?'m':'p')+(cue[2]??'0'):'';
  const line=reportedStudy('#bloodshot-'+key.join('-')+suffix);
  if(!line||question!==prefix+line+' '+item.question)return;
  const note=cue?'\nReported observation · '+cue[0].trim():'';
  if(!cut){
    const [,rate,frame,length]=key;
    return {note:'Recording · '+rate+' fps · Playhead f'+frame+' · Last frame f'+(length-1)+note+'\n\n',item};
  }
  const [,rate,shot,start,end,frame,source]=key;
  const location='Shot '+shot+' · '+rate+' fps · '+(shot===1?'Opens at f0':'Opening join f'+(start-1)+' → f'+start)+
    ' · Last frame f'+end+'\nPlayhead f'+frame+' · '+(frame-start)+' frames from the shot start · Picture source f'+source;
  return {note:location+note+'\n\n',item};
}

export function studyOffer(role,question,{limit,brief,guides,decisions,history}={}){
  if(limit||brief||guides?.length||decisions?.length||history?.length)return;
  const entry=timing(role,question);
  if(!entry)return;
  const {note,item}=entry,tests=item.checks??checks.get(role);
  return options({start:tests},
    'Choose the better first experiment for this particular question and frame. Studio supplies the frame facts and suggests the alternate check. You have no media or test results.',
    ({start})=>({answer:note+'Try first · '+start+'\n\n'+item.method+
      '\n\nCompare with this · '+tests.find(test=>test!==start)}));
}
