import {terrain} from './terrain.mjs';
import {sculpt} from '../levels/sculpt.mjs';

// A miniature of the public terrain. Coordinates and roads follow the
// editable graph. Object names never contain dialogue or creator labels.
export function questSet(data){
  const model=sculpt(.55,10,6);
  terrain(data,model.add);
  const {bytes,height}=model.finish();
  return {bytes,placement:{x:0,y:0,z:-310,height:Math.max(20,Math.round(height*.58))}};
}
