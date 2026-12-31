// A common observation passes through different crafts. No review can
// run a second one, include a private reply or change the creator's choice.
const reviews=new Map([
  ['colorist',{
    title:'Check detail at the limit',
    question:'How can I tell whether this treatment really loses detail?',
    method:'Hold the same frame and compare the original with the adjusted movie. Follow a small texture through the brightest and darkest parts. Change one setting and replay at normal speed.',
    checks:['Lower exposure on a second copy and inspect the same bright edge.','Lift a shadow in a comparison copy and look for texture on both sides.'],
    next:'lighting-artist'
  }],
  ['lighting-artist',{
    title:'Read a silhouette',
    question:'How can I check the separation between the subject and the background?',
    method:'Compare the boundary in the original and the new treatment. Follow that edge across a few frames. Try one change to the fill or rim light before changing the grade again.',
    checks:['Watch the shadow side of the subject against the background.','Trace the brightest edge of the silhouette against nearby highlights.'],
    next:'look-development-artist'
  }],
  ['look-development-artist',{
    title:'Keep shape through stylization',
    question:'Which parts of this treatment should I compare for clarity in motion?',
    method:'Review the same palette with and without the spatial effects. At playback size, check whether a moving contour stays attached to the shape. Keep the framing and timing fixed.',
    checks:['Compare color alone with the full treatment on one small contour.','Compare the same region in grayscale and look for two shapes merging.'],
    next:'cinematographer'
  }],
  ['cinematographer',{
    title:'Check the visual emphasis',
    question:'How do I tell whether the new look changes where the viewer looks first?',
    method:'Play the lead-in and the shot at the same size for two viewers. Reverse the order of the versions. Ask what each noticed first before describing the intended emphasis.',
    checks:['Check the first bright detail to draw attention away from the action.','Check the shape that stands out most at thumbnail size.'],
    next:'playability-specialist'
  }],
  ['playability-specialist',{
    title:'Keep the clue visible',
    question:'How do I check whether a player can still spot the clue in this look?',
    method:'Keep the target, hit area and input window fixed. Let a fresh player try each treatment. Record the first attempt, its time and any misses before offering a hint.',
    checks:['Test the clue at phone size with the prompt hidden.','Try the same input window under both looks without coaching.'],
    next:'accessibility-qa-specialist'
  }],
  ['accessibility-qa-specialist',{
    title:'Keep a cue readable without hue',
    question:'How can I check that the cue survives when color alone is unreliable?',
    method:'Review at the smallest intended size with color removed. Add one shape, motion or text cue and check whether the response is still clear with sound off and captions on.',
    checks:['Test whether shape alone distinguishes the cue in grayscale.','Check the cue with captions on and playback muted.'],
    next:'colorist'
  }]
]);
export const movieRoles=[...reviews.keys()];
export function movieReview(id){return reviews.get(id);}

// A client-reported comparison refers to one frame of the original MP4
// and its adjusted counterpart. It cannot authorize a pin or identify media.
export function movieNote(hash){
  const parts=/^#bloodshot-g-(24|30)-([1-9]\d{0,4})-(0|[1-9]\d{0,5})-([34])-([0-4])-([0-4])-(\d{1,3})-(\d{1,3})-(\d{1,3})-(\d{1,4})-(\d{1,4})$/u.exec(hash);
  if(!parts)return;
  const values=parts.slice(1).map(Number);
  if('#bloodshot-g-'+values.join('-')!==hash)return;
  const [fps,shot,frame,cols,row,col,before,after,change,low,high]=values;
  if(shot>frame+1||row>12/cols||col>cols||(row===0)!==(col===0)||Math.max(before,after,change)>255||
    Math.max(low,high)>1000)return;
  const area=row?'row '+row+', column '+col:'whole frame';
  return 'Rendered B at '+fps+' fps, shot '+shot+', cut frame '+frame+'. Grid of '+cols+' columns, '+area+
    '. Brightness '+before+' → '+after+', mean channel change '+change+
    '. Newly at a low limit '+low/10+'%, high '+high/10+'%.';
}

// Only an exact round trip gets the guided inspection choices. Any text
// the creator adds still goes through their normal conversation.
export function movieObservation(text){
  const digits=text.match(/\d+(?:\.\d+)?/gu)?.map(Number);
  if(!digits)return;
  if(text.includes('whole frame'))digits.splice(4,0,0,0);
  if(digits.length!==11)return;
  digits[9]=Math.round(digits[9]*10);
  digits[10]=Math.round(digits[10]*10);
  if(movieNote('#bloodshot-g-'+digits.join('-'))!==text)return;
  const [low,high]=digits.slice(-2);
  const check=low||high?low>high?'Compare the darkest edge here at normal speed.':'Check the brightest edge here at normal speed.':
    'Compare the subject and the background at normal speed.';
  return 'Reported on this device · '+text+' New limits count channel endpoints against the original movie. '+check+' These readings do not determine which look to use.';
}
