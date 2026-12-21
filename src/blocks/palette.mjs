// A fixed sRGB palette. Index zero is always air.
const tones={air:0x000000,lime:0xeee0c5,chalk:0xfff7da,stone:0xb5aca4,brick:0xc9684c,
  oak:0xdf9552,cedar:0x995032,steel:0x375067,jade:0x278778,red:0xc84339,brass:0xffad38,
  iron:0x272c3e,glass:0x86dce3,leaf:0x3d9868,lamp:0xffe796,books:0xcc4639,slate:0x746771,
  grass:0x8abb58,moss:0x628b55,pine:0x2a6450,leaflet:0xa4c940,clay:0x945b45,bark:0x734436,
  petal:0xff8373,marigold:0xffd154,denim:0x316995,coral:0xf05439,dusk:0xa0759d,sand:0xf2c884};
export const palette=Object.values(tones);
export const ink=Object.fromEntries(Object.keys(tones).map((name,i)=>[name,i]));
export function noise(x,y,z){
  let h=Math.imul(x,7351)^Math.imul(y+378,91577)^Math.imul(z+627,45247);
  h=Math.imul(h^(h>>>16),0x7feb352d);
  h=Math.imul(h^(h>>>15),0x846ca68b);
  return ((h^(h>>>16))>>>0)/4294967296;
}
