import {randomUUID} from 'node:crypto';
import {workflows} from '../../src/workspace/workflows.mjs';

export function savedCards(store,p,more=0){
  const {lead,jobs,goal,test}=workflows.get('trailer');
  const {id}=store.workflows.save(p,{request:randomUUID(),parent:null,
    plan:{key:'trailer',lead,jobs,goal,test,brief:'A boat follows the last light.'}});
  const fields={title:'Night Crossing',hook:'One lamp still burns.',other:'Would you cross?',
    action:'Take a closer look',format:'portrait',framing:'fill',focus:'25',palette:'coral',
    audience:'Private viewer note',proof:'Private evidence note'};
  const save=(previous,data)=>store.workflowOutputs.save(p,id,{fields:data,previous,sources:{},request:randomUUID()});
  const first=save(0,fields);
  for(let i=1;i<=more;i++)save(i,{...fields,hook:'Later version '+(i+1),other:''});
  const path='/studio/projects/'+p+'/workspace/'+id+'/output/'+first;
  return {path,first,fields};
}
