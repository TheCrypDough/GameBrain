import {StudioError} from '../studio-fields.mjs';
import {reviewAnswers} from '../review-answers.mjs';
import {choiceResult} from '../production/choice-exercise.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {sampleEnvironment} from '../environment-sampler.mjs';
import {snowAt,readLand,landSettings,landFields} from './plan.mjs';
import {createGrid} from './grid.mjs';
import {floorAt} from './traversal.mjs';
import {cameraFrames,maxFrames,fps} from './shots.mjs';
import {landingWindow} from './landing-exercise.mjs';

export function landingAnswers(db,p,{take,pin,version,frames}){
  const rows=reviewAnswers(db,p,'landing.'+take+'.'+pin+'.*',version);
  return rows.map(({subject,author,body,kind,role})=>{
    const {picture}=landingKey(subject);
    const window=landingWindow(picture,frames);
    const test=kind==='landing'&&Object.hasOwn(jobs,role)&&choiceResult(body,Object.keys(window));
    return {picture,author,...(test?{target:window[test.side],reason:test.why,check:test.check}:{body})};
  });
}

const jobs={
  cinematographer:'Cinematographer, compare horizon, framing and lens at the handoff. What should stay in view?',
  editor:'Editor, choose the moment where the viewer has time to read the cut. Give a rhythm test.',
  'weather-systems-specialist':'Weather Systems Specialist, test whether the light and weather make the route hard to see.',
  'playability-specialist':'Playability Specialist, test the first input and whether the player can find a route without help.'
};

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
export function landingKey(subject){
  const [kind,take,pin,number,...extra]=subject.split('.');
  if(kind!=='landing'||!uuid.test(take)||!uuid.test(pin)||!/^[1-9]\d{0,2}$/u.test(number)||+number>maxFrames||extra.length)
    throw new StudioError('Choose a picture in a saved landscape movie.');
  return {take,pin,picture:Number(number)};
}
export const landingPath=({take,pin,picture})=>'/landscape/'+take+'#movie-'+pin+'-'+(picture-1);

// Derive a small set of measurements from the very same camera and
// weather samples used by the renderer. No coordinates leave this file.
function measurements(data,window){
  const land=readLand(data),plan=landSettings(land),grid=createGrid(plan);
  const frames=cameraFrames(data,{water:plan.water,ground:(x,y)=>floorAt(grid,x,y)});
  const fixed=n=>Number(n.toFixed(1));
  const settings=['landform','light','weather'].map(key=>landFields[key][1][land[key]]);
  const evidence=Object.fromEntries(Object.keys(jobs).map(role=>[role,{}]));
  const assembly=[settings.join(' · ')+' · '+fps+' fps',...Object.entries(window).map(([name,n])=>{
    const {index,view,second}=frames[n-1];
    const state=sampleEnvironment(plan.profile,second);
    const floor=Math.max(plan.water,floorAt(grid,view.east,view.north));
    const start=1+data.shots.slice(0,index).reduce((sum,s)=>sum+s.frames,0);
    const end=start+data.shots[index].frames-1;
    const lens=fixed(view.lens),pitch=fixed(view.pitch),height=fixed(view.up-floor);
    const visibility=Math.round(state.visibility),rain=fixed(state.rain);
    const snow=plan.snow&&Math.round(snowAt(plan,second)*100)+'% snow intensity';
    const place='Picture '+n+' · ';
    evidence.cinematographer[name]=place+lens+' mm lens at '+pitch+'° pitch, '+height+' m above the surface.';
    evidence.editor[name]=place+'Shot '+(index+1)+' runs from picture '+start+' to '+end+'. '+(end-n)+' frames follow in this shot at '+fps+' fps.';
    evidence['weather-systems-specialist'][name]=place+'The weather settings give '+visibility+' m visibility and '+(snow||rain+' mm/h of rain')+'.';
    evidence['playability-specialist'][name]=place+'Control starts from a '+lens+' mm view, '+height+' m above the surface before any flight limits.';
    return name+' · '+place+'Shot '+(index+1)+' · '+lens+' mm · Pitch '+pitch+'° · '+
      height+' m above surface · Visibility '+visibility+' m · '+(snow||'Rain '+rain+' mm/h')+' · Shot spans '+start+'–'+end;
  })];
  return {assembly,evidence};
}

export const landingReview={
  label:'Control handoff',
  reference(db,p,{take,pin,picture}){
    // Check again when an edited draft is posted, including a private note.
    return db.prepare(`SELECT t.version FROM landscape_movie m JOIN landscape_take t ON t.id=m.take
      JOIN project_library_version v ON v.project_id=t.project_id AND v.version_id=m.version_id
      WHERE t.project_id=? AND m.take=? AND m.version_id=? AND json_extract(m.report,'$.frames')>=?`).get(p,take,pin,picture);
  },
  view(store,p,key){
    const {take,pin,picture}=key;
    const saved=store.landscapeMovies.byPin(p,pin);
    if(saved?.take!==take||picture>saved.frames)throw new StudioError('Choose a pinned landscape movie in this project.',404);
    const {version,data}=store.landscapes.open(p,take);
    const window=landingWindow(picture,saved.frames);
    const {assembly,evidence}=measurements(data,window);
    const request=reviewQuestions(['When should the player take control? Pick one of these moments. You have settings only. Propose a test without claiming to have seen or played this scene.',...assembly],jobs);
    request.parts.landing=evidence;
    return {...request,version,assembly,title:'Landscape · Picture '+picture+' ·',link:landingPath(key),
      reopen:'Return to picture '+picture,
      disclosure:'Uses only camera, timing, terrain and weather measurements. No frames, audio, titles, coordinates or notes are attached. Separate replies get one question each. If you edit or hand off the draft, the selected crew can see all its text.'};
  }
};
