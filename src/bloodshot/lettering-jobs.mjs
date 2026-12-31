// These jobs specialize the existing titlemove assignments. Keep the
// established field names so the same eleven handoffs can be followed.
export const letterJobs={
  'motion-graphics-designer':['titleHold','Choose a pace that leaves time to read after the title settles. Pass a reading priority and a still alternative to the layout team.'],
  'ui-ux-designer':['titleFlow','Choose a vertical position to protect the requested part of the picture. Describe a paused check with controls visible.'],
  'color-direction-specialist':['titleRead','Choose a type and color treatment for the purpose, space and line count. Identify one local contrast check for the compositor.'],
  'compositor':['titleEntry','Choose one movement for the letters and backing together. Respect the reading priority and hand off a frame check.'],
  'film-delivery-specialist':['titleMaster','Choose a watch copy for this audience. Specify a comparison on the smaller screen and how to keep the editable project.']
};
export function letterShape(role,job){
  if(!Object.hasOwn(letterJobs,role))return;
  const [shape,task]=letterJobs[role];
  if(task===job)return shape;
}

function pick(key,label,choices){
  return [key,label,Math.max(...choices.map(c=>c.length)),'Choose one. '+choices.join(' / '),choices];
}
const check=choices=>pick('check','Try this',choices);
const pass=choices=>pick('handoff','Next question',choices);
export const letterForms={
  titleHold:[
    pick('copy','Reading priority',['Keep attention on the words.','Give the action room.','Make the cue clear without sound.']),
    pick('window','Pace',['Quick','Medium','Slow']),
    ['safe','Still alternative',140,'Suggest a comparison with Still at the same timing. Use only the reported counts.'],
    check(['Read once through the solid part of the strip.','Try it muted at phone size.','Read from the settled frame.']),
    pass(['Can the eye return to the picture?','Can the words hold still longer?','Will the next action get enough space?'])
  ],
  titleFlow:[
    pick('flow','Position',['Top','Middle','Bottom']),
    ['states','Keep clear',135,'Name the area to protect and a reason to check it locally. Honor the requested region.'],
    pick('feedback','While paused',['Check the top edge.','Check the middle of the picture.','Show the player controls.']),
    check(['Pause on the first fully visible frame.','Scrub through the entrance.','Read with the playback controls visible.']),
    pass(['Could the letters cover an action?','Do both lines clear the controls?','Can a viewer find the words quickly?'])
  ],
  titleRead:[
    pick('palette','Style',['Subtitles','Cinema','Headline']),
    pick('shift','Compare',['Look for letters disappearing into the background.','Check whether the backing hides the action.','Try a more compact style at phone size.']),
    pick('read','Contrast check',['Check a bright frame under the words.','Check the darkest frame.','Check the backing over a cut.']),
    check(['Try a smaller screen.','Watch with sound off.','Compare with the compact white style.']),
    pass(['Can both lines be read at full speed?','Does the type stay clear of the action?','What changes as the letters settle?'])
  ],
  titleEntry:[
    pick('stack','Movement',['Still','Fade','Rise','Move closer']),
    ['edge','Reason to compare',145,'Name a sign that this movement helps or distracts a viewer reading the line. Avoid technical instructions.'],
    pick('delivery','Review pass',['Replay from before the line.','Check the first fully visible frame.','Compare the exit with Still.']),
    check(['Read through the hold.','Watch the entry and exit muted.','Check that the backing stays with the letters.']),
    pass(['Does the move distract from the words?','Can the viewer finish the line?','Should this version have a separate subtitle track?'])
  ],
  titleMaster:[
    pick('master','Viewing copy',['Captioned MP4','Clean MP4 with VTT','Clean MP4 with SRT']),
    pick('derivative','Keep editing',['Save a new title ZIP.','Include the captioned MP4 in the ZIP.']),
    ['qc','Playback check',150,'Name one observable difference to check on a phone. Separate subtitles contain words and timing only.'],
    check(['Check one line at normal speed.','Check with sound off.','Check the gap after the last word.']),
    pass(['Can the audience read the line?','Which version should the creator keep?','Can the original be reopened?'])
  ]
};

// Refine the choices from the visible, measurement-only brief. Preserve
// the original form and its values when reopening an earlier assignment.
export function titleField(shape,brief,field){
  const [key,label,,,choices]=field;
  if(shape==='titleFlow'&&key==='flow'){
    const reserve=/Keep clear · (Top|Middle|Bottom) third\./u.exec(brief)?.[1];
    if(reserve)return pick(key,label,choices.filter(c=>c!==reserve));
  }
  if(shape==='titleEntry'&&key==='stack'&&/ [1-4] frames with \d+ fully still\./u.test(brief))
    return pick(key,label,['Still']);
  return field;
}

export const titleDirections='Use only the supplied measurements. Preserve the wording and timing. Keep clear means leave that third empty, so choose a different position. A quick pace leaves longer to read. Still removes movement entirely. Subtitles use compact white sans-serif on dark green. Cinema uses warm ivory serif on translucent brown. Headline uses large gold sans-serif on dark brown. A separate subtitle file leaves styling to the player. Suggest a visible test for the creator. Do not claim to see the movie.';
