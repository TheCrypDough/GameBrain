import { routeData,studyPage } from './rehearse.mjs';

export function inspectionPage(report,{plan,film,geometry,light,quality},version){
  return studyPage({...routeData(plan,film),...report,version,
    light:light.time,quality,baseMaps:geometry.texturesBytes},true);
}
