import {cameraOptions as choices} from '../rooms/camera-inspection.mjs';

// These five jobs keep the existing platefit field names. The technical
// art crew can pass eleven decisions without handling private landmarks.
export const matchJobs={
  'photoreal-integration-supervisor':['matchAnchor','Choose one detail for a camera alignment check. Explain why that depth or the independent point matters to the creator.'],
  'blender-camera-and-shots-specialist':['matchLens','Choose a magnification for inspecting that detail. Explain how to test for a framing or lens issue without moving the camera.'],
  'lighting-artist':['matchLight','Choose a temporary brightness treatment for both pictures. Help separate a lighting difference from a misplaced edge.'],
  'compositor':['matchEdge','Choose a way to compare the two pictures. Explain how to find a double edge or a displaced corner.'],
  'colorist':['matchColor','Choose color or black and white for the comparison. Give one sign of a mismatch to inspect before leaving the reference.']
};

export function matchShape(role,job){
  if(Object.hasOwn(matchJobs,role)&&matchJobs[role][1]===job)return matchJobs[role][0];
}

function pick(key,label,items){
  return [key,label,Math.max(...items.map(v=>v.length)),'Choose one. '+items.join(' / '),items];
}
const check=items=>pick('check','Try this',items);
const pass=items=>pick('handoff','Next question',items);
export const matchForms={
  matchAnchor:[
    pick('plate','Detail',choices.detail),
    pick('ground','Anchor',['Use a hard corner.','Find a point on a fixed surface.','Avoid shadows and reflections.']),
    pick('match','What to look for',['A displaced corner can reveal a bad pair.','A near edge can show a sideways shift.','Distant details help check the viewing angle.','A separate point can reveal a misleading fit.']),
    check(['Check the separate point first.','Compare near and far edges.','Check the outer edge of the frame.']),
    pass(['Does the lens need another check?','Could the photo have been cropped?','Does the route leave enough space?'])
  ],
  matchLens:[
    pick('camera','Magnification',choices.zoom),
    pick('keys','Framing',['Compare a far corner next.','Look for drift near the frame edge.','Compare the near edge first.']),
    pick('clearance','Camera check',['Check both edges for a crop.','Compare the headroom at the film crop.','Check the floor where control returns.','Check for a tilted horizon.']),
    check(['Compare the center with both edges.','Try the full frame.','Check the horizon before moving.']),
    pass(['Could brightness be hiding the line?','Which edge would cast a shadow?','Is the shift visible at two depths?'])
  ],
  matchLight:[
    pick('light','Brightness',choices.light),
    pick('response','Lighting test',['Check the solid corner beside a shadow.','Compare an edge away from reflections.','Check shape before matching brightness.']),
    pick('budget','Compare against',['Return to original brightness.','Check a second hard edge.','Look for movement in reflections.']),
    check(['Check a shaded corner.','Look on both sides of the contact.','Avoid comparing only bright patches.']),
    pass(['Does the solid edge still move?','Is a shadow being mistaken for a corner?','Is the edge clear in both pictures?'])
  ],
  matchEdge:[
    pick('stack','Comparison',choices.mode),
    pick('edge','Edge check',['Move the slider slowly across a straight line.','Switch between the two ends of the slider.','Pause midway and inspect the corner.']),
    pick('delivery','Second pass',['Compare without the guides.','Alternate fully between photo and set.','Check the opposite side.']),
    check(['Check for a second outline.','Watch the corner at both extremes.','Check whether the shadow moves alone.']),
    pass(['Does the same edge move without color?','Could contrast hide a second outline?','Does a color shift look like movement?'])
  ],
  matchColor:[
    pick('balance','Color',choices.color),
    pick('look','Subject',['Look at a neutral area.','Compare the lightest patch.','Compare a dark silhouette.']),
    pick('match','Final check',['Check for a color jump without movement.','Look for a second silhouette.','Compare the shape again at original brightness.']),
    check(['Look for a brightness jump.','Compare the edge in both modes.','Check the silhouette at full size.']),
    pass(['Is the same detail aligned in both views?','Would a new pair improve this test?','Which point should the creator check next?'])
  ]
};

// Keep saved vocabulary stable. Constrain only new proposals, so a later
// revision or a fixed field can never silently rewrite a creator choice.
export function matchField(shape,brief,field){
  const [key,label,,,options]=field;
  const frame=/(Set up a shot|Return to play|Check the room) · \w+ · (\d+) × (\d+) · lens/u.exec(brief);
  const largest=/Largest miss (?:(\d+(?:\.\d+)?) px|offscreen)\. (Within tolerance|Blocked by mismatch)\./u.exec(brief);
  if(!frame||!largest)return field;
  const play=frame[1]==='Return to play',film=frame[1]==='Set up a shot';
  const missed=largest[2]==='Blocked by mismatch';
  const distance=largest[1]?Number(largest[1]):Infinity;
  const choose=items=>pick(key,label,items);
  if(shape==='matchAnchor'&&key==='plate'){
    if(missed)return choose(['Largest miss','Last pair']);
    if(distance<.5)return choose(play?['Nearest detail','Last pair']:
      film?['Farthest detail','Last pair']:['Nearest detail','Farthest detail']);
  }
  if(shape==='matchLens'&&key==='camera'){
    const span=Math.min(Number(frame[2]),Number(frame[3]));
    if(distance>span*.38)return choose(['Full frame']);
    if(distance>span*.19||play)return choose(['2×','Full frame']);
  }
  if(shape==='matchLens'&&key==='clearance'){
    if(play)return choose(['Check the floor where control returns.','Check for a tilted horizon.']);
    return choose(options.filter(line=>!line.includes('control returns')&&(film||!line.includes('film crop'))));
  }
  if(shape==='matchLight'&&key==='light'){
    if(brief.includes('Concern · Deep shadows.'))return choose(['As shot','Lift dark areas']);
    if(brief.includes('Concern · Bright surfaces.'))return choose(['As shot','Dim bright areas']);
  }
  if(shape==='matchColor'&&key==='balance'&&brief.includes('Concern · Distracting colors.'))
    return choose(['Black and white']);
  return field;
}

export const matchDirections='You have aggregate camera errors and the creator’s viewing concern. Propose checks in plain language. Larger misses deserve inspection before use. Last pair was excluded from the fit. Zoom may reduce to show both marks. A wipe slides the boundary between pictures. A dissolve blends them. Brightness and color affect only the comparison. Do not claim to see images or approve the pose. Never suggest bypassing a blocked match or a clearance check.';
