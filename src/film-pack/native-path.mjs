// Reflected fields in Unity and Unreal cannot reliably distinguish a null
// object inside an array from a point with default coordinates (0, 0).
// A negative pair means no target. Keep every frame including those gaps.
export function nativePath(choice){
  if(!choice)return undefined;
  const {fps,width,height,copy,points}=choice;
  return {fps,width,height,copy,points:points.map(p=>p??{x:-1,y:-1})};
}
