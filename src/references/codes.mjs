export const kinds={
  identity:['CH','Character'],outfit:['WD','Wardrobe'],place:['LO','Location'],prop:['PR','Prop'],
  voice:['VO','Voice'],style:['ST','Style'],light:['LT','Lighting'],material:['TX','Texture'],
  model:['MD','3D model'],scene:['BL','Blender scene'],motion:['MV','Movement'],plate:['PL','Footage'],
  ambience:['FX','Sound effect'],music:['MU','Score'],script:['SC','Script']
};

const prefixes=new Set(Object.values(kinds).map(([tag])=>tag));
// Match a complete code. A typo in a variant or version must not silently
// select its base, its latest revision, or part of a longer identifier.
const tag=/(?<![\p{L}\p{N}_-])([A-Z]{2}\d{2,12}(?:-\d{1,12})?)(?:[ \t]+v([1-9]\d{0,11}))?(?![\p{L}\p{N}_\p{Pd}]|[ \t]+v(?:[^\p{L}]|ersion\b|$)|\.\d)/giu;
export function assetCodes(text){
  const out=[];
  for(const hit of text.normalize('NFKC').matchAll(tag)){
    const code=hit[1].toUpperCase();
    if(prefixes.has(code.slice(0,2)))out.push({code,revision:Number(hit[2])||0});
  }
  return out;
}

export function mentions(sources){
  const grouped=new Map();
  for(const [where,words] of sources)for(const {code,revision} of words){
    const ref=revision?code+' v'+revision:code;
    if(!grouped.has(ref))grouped.set(ref,{ref,code,revision,from:[]});
    const {from}=grouped.get(ref);
    if(!from.includes(where))from.push(where);
  }
  return [...grouped.values()];
}
