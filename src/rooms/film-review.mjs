import { movieReference } from './film-store.mjs';
import { analysis } from './film.mjs';
import { follow,clear,compile } from './navigation.mjs';

const camera='blender-camera-and-shots-specialist';
const topics={
  handoff:{
    crew:['playable-film-assembly-specialist','level-designer',camera,'playability-specialist'],
    task:'At which frame should control return? The assembly specialist should give the Level Designer a first move to try. Camera and Playability, check orientation, standing clearance and what happens on a skip.'
  },
  camera:{
    crew:[camera,'film-director','continuity-editor','editor'],
    task:'Camera, propose a framing check on either side of the chosen frame. Director, name the intended point of attention. Continuity and Editorial, give one cue for a cut and one reason to hold the shot.'
  },
  light:{
    crew:['lighting-artist','texture-and-materials-artist',camera,'performance-qa-specialist'],
    task:'Lighting, design a fixed-exposure comparison. Materials, separate surface response from captured highlights. Camera and QA, repeat the test through movement and at the chosen frame.'
  },
  sound:{
    crew:['sound-effects-designer','score-composer','audio-mixer','editor'],
    task:'Sound Effects, call a sync point and hand the count to the composer. Composer and Mixer, suggest a space to leave open. Editor, explain how to check that beat at normal speed and on a skip.'
  }
};
function nearby(items,frame){
  return items.reduce((a,b)=>Math.abs(b-frame)<Math.abs(a-frame)?b:a,items[0]);
}

export const movieReview={
  reference:movieReference,label:'Location film',
  view(store,p,id){
    const {take,frame,focus}=store.roomMovies.note(p,id);
    const plan=store.library.places.rooms.latest(p,take.key,take.source).plan;
    const route=analysis(plan),pose=follow(plan)[frame],{style,version}=take;
    const {crew,task}=topics[focus];
    const hit=n=>n===null?'clear':'first hit at '+(n+1);
    const picture=style.mode==='set'?'Editable set · '+style.quality+' · '+(style.time==='blue'?'blue hour':style.time):
      style.mode==='pair'?'Two aligned photo models':'Aligned photo model';
    const assembly=[
      `Layout v${take.layout} · Film ${version} · Frame ${frame+1} / ${take.frames} at 24 fps`,
      `${picture} · horizontal field of view ${pose.fov.toFixed(1)}°`,
      `Camera path ${hit(route.camera)} · standing path ${hit(route.standing)} · can stand here: ${clear(compile(plan),pose.east,pose.north)?'yes':'no'}`,
      `Peak ground speed ${route.peak.toFixed(2)} m/s · ${route.crossings.length?'nearest doorway crossing at frame '+(nearby(route.crossings,frame)+1):'no doorway crossing'}`,
    ];
    if(style.sound==='steps'&&route.contacts.length){
      const index=nearby(route.contacts.map(v=>v.frame),frame);
      const foot=route.contacts.find(v=>v.frame===index);
      assembly.push(`Score · nearest footstep at frame ${index+1} on ${foot.surface}`);
    }else assembly.push(style.sound==='silent'?'Silent':'Score and room tone · no footstep cue');
    return {title:'Review a location film',version,assembly,crew,
      question:['Review one frame in a private location film. You have numbers only. You cannot see the set or hear the track.',
        ...assembly,task,
        'Teach the creator one repeatable test. State what would change your recommendation. Leave the decision to the creator.'].join('\n'),
      link:'/places/'+take.key+'/layout#film-'+take.id+'-'+frame,reopen:'Reopen this frame',
      disclosure:'Only the topic, version numbers, picture settings, route checks and sound timing enter this draft. The film, audio, layout, location, credits and notes stay private.'};
  }
};
