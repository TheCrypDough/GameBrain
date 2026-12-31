import {StudioError} from '../studio-fields.mjs';

// These links only select a clip and playhead. No edit or track is
// requested until the creator chooses the area, duration and sound.
export function reviewLinks(p,version,frame,fps){
  const root='/studio/projects/'+p+'/content/';
  const pick='?clip='+version+'&at='+frame+'&fps='+fps;
  return {film:root+'reframe'+pick,play:root+'details/new'+pick};
}

export function reviewMoment(store,p,query,allowed){
  if(!query.has('clip'))return;
  const clip=query.get('clip'),at=query.get('at'),fps=query.get('fps');
  if(!allowed||query.size!==3||!/^[a-f0-9-]{36}$/u.test(clip)||!['24','30'].includes(fps)||
    !/^(?:0|[1-9]\d{0,7})$/u.test(at))throw new StudioError('Choose one moment from a pinned clip.');
  store.library.videoSource(p,clip);
  return {clip,at,fps};
}

export function sourceChoices(library,p,moment){
  const choices=library.videoSources(p);
  if(moment){
    const option=choices.find(c=>c.version_id===moment.clip);
    if(!option)throw new StudioError('Pin this clip again before choosing the moment.',409);
    option.cue=moment;
  }
  return choices;
}
