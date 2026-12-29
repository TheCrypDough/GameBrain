// Existing Cel Studio references remain plain UUIDs. A prepared photograph
// carries both the exact take and the background choice for this action.
export const cutouts={keep:'Keep original',green:'Remove green',white:'Dark on white',black:'Light on black'};
export function takePart(id){
  const match=typeof id==='string'&&/^take\.(keep|green|white|black)\.([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/u.exec(id);
  return match?{key:match[1],id:match[2]}:null;
}
export const takeKey=(id,key='keep')=>'take.'+key+'.'+id;
export function actionId(id){
  const part=takePart(id);
  return part?takeKey(part.id):id;
}
