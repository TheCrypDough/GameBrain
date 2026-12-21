import { follow,clear,compile } from '../rooms/navigation.mjs';
import { area,average,selection } from './retakes.mjs';
import { angleReference } from './angle-store.mjs';

export const angleReview={
  label:'Photo coverage',reference:angleReference,
  view(store,p,id){
    const {layout,key,result}=store.angles.open(p,id);
    const path=follow(layout.plan),model=compile(layout.plan);
    const assembly=[
      `Layout v${layout.revision} · ${path.length} frames at 24 fps · ${result.counts.join(' + ')} registered cameras`,
      `Scale ${result.metric?'supplied':'estimated'} · mean samples with two distinct candidate directions out of ${area}`,
      `Film ${average(result.film)} · looking back at standing height ${average(result.back)}`
    ];
    for(const {index,side,pose,region,counts} of selection(result,path)){
      const label=side==='film'?'Film':'Looking back';
      assembly.push(`${label}, frame ${index+1} · ${region} · ${counts.empty} empty, ${counts.missing} without a close angle, ${counts.single} with one direction · ${clear(model,pose.east,pose.north)?'standing point clear':'standing point blocked'} in the drawing`);
    }
    return {version:layout.revision,title:'Plan the next photos',assembly,
      crew:['geospatial-mapping-specialist','blender-camera-and-shots-specialist','level-designer','playability-specialist'],
      question:['Plan a small follow-up photo set. You have only estimated camera overlap, never a reconstruction accuracy score.',
        ...assembly,
        'Mapping, choose a second scale check and ask Camera for one overlapping view from a different position. Level Design, explain how to check the viewpoint in the drawing. Playability, turn back on the same route and describe what would count as an improvement. Explain what to try first. Do not assume access, permission, a safe path, or what any picture shows.'].join('\n'),
      link:'/places/'+key+'/layout#angles-'+id,reopen:'Reopen this photo check',
      disclosure:'The question uses counts, timing, broad screen regions and clearance checks. Photos, names, coordinates, camera poses, model data and notes stay private.'};
  }
};
