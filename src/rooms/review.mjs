import { changeReference } from './changes.mjs';
import { follow } from './navigation.mjs';

export function summary({oldWidth,job,kind,source,from,to,blockers}){
  const count=follow(source.plan).length;
  const route=v=>!count?'no shot':v.walkHit?'standing route blocked at frame '+(v.walkHit.frame+1):'standing route clear';
  return [
    `${kind} width · ${oldWidth} m → ${job.width} m`,
    `${count} frames at 24 fps · ${job.time==='blue'?'blue hour':job.time} · ${job.quality==='full'?'furnished':job.quality}`,
    'Before · '+route(from)+' · '+from.blocked.length+' blocked camera frames',
    'After · '+route(to)+' · '+to.blocked.length+' blocked camera frames',
    blockers.length+' new checks to resolve. The centre and all other items are unchanged.',
  ];
}
export const layoutReview={
  label:'Layout comparison',
  reference:changeReference,
  view(store,p,id){
    const trial=store.library.places.rooms.changes.open(p,id);
    const assembly=summary(trial);
    return {title:'A single width change',version:trial.source.revision,assembly,
      question:`Review one proposed width change. You have the object category, the two widths, viewing settings and check counts.\n${assembly.join('\n')}\nLevel Designer, recommend a test in both directions. Unreal Specialist, explain how to verify scale and the unchanged anchor in an editor. Blender Camera and Shots Specialist, name one fixed-frame comparison. Performance QA Specialist, choose a repeatable low-detail test. If a different width would help, give one value in metres and explain why. Treat these as proposals. You have no images or project files.`,
      crew:['level-designer','unreal-specialist','blender-camera-and-shots-specialist','performance-qa-specialist'],
      disclosure:'Only the category, widths, viewing settings and check results enter this draft. The layout, images, location, names, notes and file paths stay out.',
      link:'/places/'+trial.space+'/layout/change/'+id,reopen:'Open the exact comparison'};
  },
};
