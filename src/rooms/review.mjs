import { changeReference } from './changes.mjs';
import { follow } from './navigation.mjs';
import {markReference} from './mark-store.mjs';
import {subjects,describeView,region} from './mark.mjs';

export function motion(source,job){
  const prop=source.plan.props.find(v=>v.id===job.target),{at,angle}=job.placement;
  const span=Math.hypot(at[0]-prop.at[0],at[1]-prop.at[1]);
  const turn=((angle-prop.angle+900)%360)-180;
  const round=n=>Number(n.toFixed(4));
  return {distance:round(span),turn:round(turn),before:prop};
}
function movement(kind,source,job){
  const {distance,turn}=motion(source,job);
  const change=[distance?distance+' m':'',Math.abs(turn)===180?'half turn':turn?Math.abs(turn)+'° '+(turn>0?'left':'right'):''];
  return kind+' placement · '+change.filter(Boolean).join(' · ');
}

export function summary({oldWidth,job,kind,source,from,to,blockers}){
  const count=follow(source.plan).length;
  const route=v=>!count?'no shot':v.walkHit?'standing route blocked at frame '+(v.walkHit.frame+1):'standing route clear';
  return [
    job.placement?movement(kind,source,job):`${kind} width · ${oldWidth} m → ${job.width} m`,
    (job.placement&&Number.isInteger(job.focus)?`Frame ${job.focus+1} · `:'')+`${count} frames at 24 fps · ${job.time==='blue'?'blue hour':job.time} · ${job.quality==='full'?'furnished':job.quality}`,
    'Before · '+route(from)+' · '+from.blocked.length+' blocked camera frames',
    'After · '+route(to)+' · '+to.blocked.length+' blocked camera frames',
    blockers.length+' new checks to resolve. '+(job.placement?'Dimensions, surfaces, other parts and camera marks are unchanged.':
      'The centre and all other items are unchanged.'),
  ];
}
export const layoutReview={
  label:'Layout comparison',
  reference:changeReference,
  view(store,p,id){
    const trial=store.library.places.rooms.changes.open(p,id);
    const assembly=summary(trial);
    if(trial.job.placement){
      return {title:'Review a prop placement',version:trial.source.revision,assembly,
        crew:['level-designer','blender-build-specialist','blender-camera-and-shots-specialist','playability-specialist'],
        question:[
          'Review one proposed placement change. Use the movement and check results only. You have no images, file or scene.',
          ...assembly,
          'Level Designer, choose one approach and hand a clearance test to Playability. Blender Build, explain how to check that the visible prop and its wire shape agree. Camera, pick a repeatable angle for the comparison.',
          'Explain how a beginner can spot an unintended change. Recommend what to test before keeping or undoing the placement.'
        ].join('\n'),
        disclosure:'Only category, amount moved or turned, view settings and check results enter this draft. The source file, positions, names, location, media and notes stay out.',
        link:'/places/'+trial.space+'/layout/change/'+id,reopen:'Open the exact comparison'};
    }
    return {title:'A single width change',version:trial.source.revision,assembly,
      question:`Review one proposed width change. You have the object category, the two widths, viewing settings and check counts.\n${assembly.join('\n')}\nLevel Designer, recommend a test in both directions. Unreal Specialist, explain how to verify scale and the unchanged anchor in an editor. Blender Camera and Shots Specialist, name one fixed-frame comparison. Performance QA Specialist, choose a repeatable low-detail test. If a different width would help, give one value in metres and explain why. Treat these as proposals. You have no images or project files.`,
      crew:['level-designer','unreal-specialist','blender-camera-and-shots-specialist','performance-qa-specialist'],
      disclosure:'Only the category, widths, viewing settings and check results enter this draft. The layout, images, location, names, notes and file paths stay out.',
      link:'/places/'+trial.space+'/layout/change/'+id,reopen:'Open the exact comparison'};
  },
};

const teams={
  framing:['blender-camera-and-shots-specialist','Blender Camera and Shots Specialist, check the silhouette on the held frame and the frames on either side.'],
  clearance:['level-designer','Level Designer, test approach and exit with the same player radius.'],
  light:['lighting-artist','Lighting Artist, propose a locked-exposure comparison and one lighting adjustment.'],
  detail:['performance-qa-specialist','Performance QA Specialist, compare the detail at a fixed frame and frame times during movement.'],
  scale:['unreal-specialist','Unreal Specialist, verify one physical width, the pivot and scale after import.']
};

export const markupReview={
  label:'Marked comparison',
  reference:markReference,
  view(store,p,id){
    const {trial,mark:{record}}=store.library.places.rooms.marks.open(p,id);
    const focus=subjects[record.topic]+' · '+region(record)+' · '+describeView(record);
    const assembly=[focus,...summary(trial)];
    if(record.angle==='film'){
      const n=record.frame,count=follow(trial.source.plan).length;
      const pass=r=>r.blocked.some(b=>b.frame===n)?'camera obstruction':'no camera hit';
      assembly.push('At this frame, before — '+pass(trial.from)+', after — '+pass(trial.to)+
        '. Replay frames '+Math.max(1,n-5)+'–'+Math.min(count,n+7)+' at 24 fps.');
    }
    const [lead,request]=teams[record.topic];
    const crew=[lead,...['level-designer','unreal-specialist','blender-camera-and-shots-specialist',
      'performance-qa-specialist'].filter(v=>v!==lead)].slice(0,4);
    const task=record.mode==='plan'?'Use the selected part of the plan.':'Use the same viewing angle for both versions.';
    const change=trial.job.placement?'placement':'width';
    return {title:'Review a marked view',version:trial.source.revision,assembly,crew,
      question:`Review the creator’s marked area. ${task}\n${assembly.join('\n')}\n${request} Explain the first check to a beginner. Ask the next specialist to test what could go wrong. Finish with one observable reason to keep or undo the proposed ${change}. You have a screen region and measurements only. You cannot see the drawing, scene or notes.`,
      link:'/places/'+trial.space+'/layout/change/'+trial.id+'#mark-'+id,reopen:'Open this marked view',
      disclosure:`Only the focus, approximate screen area, view, ${change==='placement'?'movement':'widths'} and check results enter the draft. The strokes, picture, plan, location and note stay private.`};
  }
};

export const departmentReview={
  label:'Linked Blender set',
  reference:'SELECT revision AS version FROM place_layout WHERE project_id=? AND id=?',
  view(store,p,id){
    const {space,revision,plan}=store.library.places.rooms.forCrew(p,id);
    const frames=follow(plan).length;
    const openings=plan.walls.reduce((n,v)=>n+v.openings.length,0);
    const assembly=[
      'Ground · '+plan.floors.length+' floors',
      'Architecture · '+plan.walls.length+' walls · '+openings+' openings',
      'Props · '+plan.props.length+' furnishings',
      'Stage · '+(frames?frames+' frames at 24 fps':'Start camera only')
    ];
    return {title:'Plan a linked Blender set',version:revision,assembly,
      crew:['level-designer','blender-build-specialist','texture-and-materials-artist','blender-camera-and-shots-specialist'],
      question:[
        'Use these layout counts to plan one reversible art change. No scene, pictures or editor results are available.',
        ...assembly,
        'Level Designer, pick a clearance check to hand to Architecture. Blender Build Specialist, describe the linked collection and collision check at one origin.',
        'Materials, propose one isolated surface change with a control part. Camera, show how to compare the same frame under a second light and check player height.',
        'Give the creator one reason to undo. Explain each step for a beginner.'
      ].join('\n'),
      link:'/places/'+space+'/layout#linked-'+id,reopen:'Open the source layout',
      disclosure:'Only counts and camera timing enter the draft. No location, geometry, media, names, credits or notes are included.'};
  }
};
