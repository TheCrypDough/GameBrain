import { relative } from './span.mjs';
import { spanReference } from './span-store.mjs';

export const distanceReview={
  label:'Distance check',reference:spanReference,
  view(store,p,id){
    const {version,place,capture,value,stats}=store.spans.open(p,id);
    const source=span=>span.kind==='detail'?'a marked feature':'two camera positions';
    const trend=stats.percent>1e-9?(stats.difference>0?'longer':'shorter'):'the same length';
    const assembly=[
      'Scale from '+(value.reference?source(value.reference):'the supplied end camera distance')+' · Compared with '+source(value.sample),
      'Estimated length '+trend+' · '+relative({...stats,value})+' difference · '+(stats.pass?'within':'outside')+' the chosen '+value.tolerance+'% tolerance'
    ];
    return {version,title:'Check scale before training',assembly,
      crew:['geospatial-mapping-specialist','blender-camera-and-shots-specialist','level-designer','playability-specialist'],
      question:['Help me decide whether to trust a camera reconstruction for a scene.',
        ...assembly,
        'Mapping, explain an independent check. Camera, show how parallax and repeated patterns can mislead a match. Level Design, explain how the difference could affect a doorway. Playability, propose a reversible test before treating the geometry as walkable. No photos or actual distances are attached. Do not infer site access or certify measurements from one test.'].join('\n'),
      link:'/places/'+place+'/reconstruct/'+capture+'/measure?check='+id,reopen:'Reopen this distance check',
      disclosure:'The crew draft uses the methods, relative difference and tolerance. Images, photo numbers, marks, actual dimensions, names and positions stay private.'};
  }
};
