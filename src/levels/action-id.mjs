// Existing Cel Studio references remain plain UUIDs. A prepared photograph
// carries its exact take, background choice and optional 1-based held pose.
// Ordinary takes remain byte-for-byte the same.
export const cutouts={keep:'Keep original',green:'Remove green',white:'Dark on white',black:'Light on black'};
export function takePart(id){
  const match=typeof id==='string'&&/^take\.(keep|green|white|black)\.([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(?:\.([1-9]|[1-3][0-9]|4[0-8]))?$/u.exec(id);
  return match?{key:match[1],id:match[2],pose:Number(match[3]??0)}:null;
}
export const takeKey=(id,key='keep',pose=0)=>'take.'+key+'.'+id+(pose?'.'+pose:'');
export function actionId(id){
  const part=takePart(id);
  return part?takeKey(part.id):id;
}
