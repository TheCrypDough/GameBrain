// Only a workflow save and its Canvas discussion can join the same lineup
// write. A request body can never supply an active transaction token.
const active=new WeakMap();

export function inLineup(db,write,operation){
  return write(()=>{
    const token={};
    active.set(token,db);
    try{return operation(token);}
    finally{active.delete(token);}
  });
}
export function lineupWriter(db,write,token){
  if(token===undefined)return write;
  if(active.get(token)!==db)throw new Error('Inactive lineup transaction.');
  return operation=>operation();
}
