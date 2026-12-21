import { viewCheckReference } from './view-store.mjs';

export const newViewReview={
  label:'Extra photo check',reference:viewCheckReference,
  view(store,p,id){
    const {pose,version,place,capture}=store.viewChecks.open(p,id);
    const {features,sources,cells,nearby,median}=pose;
    const assembly=[
      features+' distinct matches · '+sources+' supporting cameras · '+median.toFixed(2)+' px median miss',
      cells.filter(n=>n>=2).length+' of 12 areas with at least two matches'+(nearby?' · close to an original camera':'')
    ];
    return {version,title:'Check an angle left out of training',assembly,
      crew:['geospatial-mapping-specialist','blender-camera-and-shots-specialist','lighting-artist','playability-specialist'],
      question:['Help me judge an extra photograph against the model of a place. You have only the camera match statistics.',
        ...assembly,
        'Mapping, tell Camera which assumptions to check before comparing edges. Camera, suggest a fixed detail and hand the comparison to Lighting to separate exposure from shape. Playability, choose a turn where I should look back and explain how to repeat it after a correction. Do not infer what the pictures show or certify the location or its scale.'].join('\n'),
      link:'/places/'+place+'/reconstruct/'+capture+'?extra='+id,reopen:'Open the extra camera check',
      disclosure:'The draft uses counts and a camera fit summary. The photos, names, positions, landmark data, model and notes stay private.'};
  }
};
