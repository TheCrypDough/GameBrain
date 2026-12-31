import {StudioError} from '../studio-fields.mjs';
import {checkGrid} from './surface-data.mjs';

export function surfaceTrack(value,range,size){
  try{return checkGrid(value,range,size);}
  catch{throw new StudioError('The surface did not match the selected patch. Choose a clearer reference picture.',409);}
}
