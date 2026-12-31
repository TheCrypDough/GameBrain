import {references} from './reference-lines.mjs';

// A color-only request has no subject description. Let the artists choose
// concrete tests without filling the missing picture with an imagined scene.
const checks={
  paintStyle:{
    shape:['Find the broadest outline against the background.','Compare the outer edge where light meets shadow.','Trace the largest uninterrupted shape at phone size.'],
    check:['Squint at both moments. Does the same outline still catch your eye first?','Reduce both views to phone size. Where do two shapes first merge?'],
    handoff:['Choose an accent that keeps the main outline readable.','Check how the edge reads against both the light and dark areas.']
  },
  paintPalette:{
    accent:['Compare the strongest warm area with its cooler surroundings.','Keep one accent separate from the dominant midtone.','Check the brightest accent against the lightest nearby surface.'],
    check:['Compare the same accent at both moments. Does it draw attention away from the subject?','Temporarily reduce saturation. Does the bright area still lead the eye?'],
    handoff:['Keep a visible step between the accent and its surroundings.','Check the two closest colors in grayscale before adding tint.']
  },
  paintRamp:{
    mapping:['Keep the shadow side distinct from the darker background.','Look for two adjacent middle tones merging at the edge.','Check the transition from a midtone into the brightest area.'],
    check:['Slowly drag the split across a gentle gradient. Watch for new stripes.','Check a shadow boundary at both moments. Can you still tell which shape is closer?'],
    handoff:['Check the brightest edge before increasing glow.','Watch the darkest patch for loss of texture as the exposure changes.']
  },
  paintLight:{
    detail:['Check the boundary between the two brightest areas.','Look for surface detail just outside the strongest highlight.','Check whether two light patches remain separate.'],
    check:['Compare a fixed midtone in both frames before adjusting the whole shot.','Toggle the adjustment on a bright edge and see if a fine line disappears.','Check a dark patch and a highlight. Can you distinguish the same small details in each?'],
    handoff:['Compare the brightest edge at phone size.','Check the outline in grayscale before adding contrast.']
  },
  paintEdge:{
    cue:['Watch the thinnest edge where the subject meets the background.','Compare the gap between the two closest shapes.','Follow the darkest outline through both moments.'],
    check:['Reduce the image to phone size. Do you lose a small gap or a thin line?','Switch to grayscale and compare the same edge at each moment. Which view reads faster?'],
    handoff:['Keep the version with a clearer outline if the highlight detail survives.','Try less contrast if the narrowest gap disappears.']
  }
};

// Pair each approved inspection choice with the matching instrument. A
// hand-written check remains text unless it exactly matches such a choice.
const instruments=new Map();
for(const [shape,modes] of Object.entries({
  paintStyle:['phone','phone'],paintPalette:['color','mono'],paintRamp:['change','clip'],
  paintLight:['color','clip','clip'],paintEdge:['phone','mono']
})){
  checks[shape].check.forEach((check,i)=>instruments.set(check,modes[i]));
}
export function inspectionMode(check){return instruments.get(check);}

export function guideLook(packet,shape,revision){
  packet.stage='Propose settings for the same frame. Use exact menu labels. You have no image. Keep the subject supplied by the creator. No invented characters, props, story or scenery. Describe a check to try and never claim a result. The five colors run from shadow to highlight.';
  const {trial,colors,readings,hasSubjectBrief}=references(packet.creatorBrief);
  if(!trial&&!colors&&!readings)return;
  packet.reference={trial,colors,...(readings&&{readings})};
  if(readings)packet.stage+=' Readings describe a selected area of the paused frame before and after grading. A high or low is the percentage of pixels newly reaching a channel limit. If either is above zero, prioritize a check for detail at that limit. Do not infer what the area contains.';
  packet.stage+=' The reference gives values for comparison. A menu choice is an alternative, never a measurement. Compare the reference against the original before trying any proposed style.';
  if(hasSubjectBrief||revision||packet.creatorCorrection)return;
  packet.stage+=' The creator supplied no subject. Use the provided inspection choices for descriptions, checks and handoffs. Preserve the existing world unless the creator fixed a world.';
  const options={...checks[shape]};
  if(shape==='paintLight'&&readings?.some(({high,low})=>high||low))
    options.check=options.check.filter(choice=>inspectionMode(choice)==='clip');
  return {
    constrain({properties}){
      for(const [key,choices] of Object.entries(options)){
        if(properties[key])properties[key].enum=choices;
      }
      if(properties.world)properties.world.enum=['Your own world'];
    },
    check(raw){
      for(const [key,choices] of Object.entries(options)){
        if(Object.hasOwn(raw,key)&&!choices.includes(raw[key]))return false;
      }
      return !Object.hasOwn(raw,'world')||raw.world==='Your own world';
    }
  };
}
