import {explore} from './search.mjs';
import {readRules} from './rules.mjs';
self.onmessage=({data})=>{
  try{self.postMessage(explore(readRules(data)));}
  catch(error){self.postMessage({error:error.message});}
};
