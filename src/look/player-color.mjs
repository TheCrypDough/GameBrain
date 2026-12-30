// Only this small numeric palette is needed outside the studio.
export function portableColor({mix,palette,grade:{light,contrast,color,warmth,tint,bands}}){
  return {mix,palette:[...palette],light,contrast,color,warmth,tint,bands};
}
