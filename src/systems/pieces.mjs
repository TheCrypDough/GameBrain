export function tag(name,cls,body){
  const node=document.createElement(name);
  if(cls)node.className=cls;
  if(body!==undefined)node.textContent=body;
  return node;
}
export function button(title,run,cls){
  const node=tag('button',cls,title);
  node.type='button';
  node.onclick=run;
  return node;
}

// Cut each resource from its own silhouette and three planes of color.
const cuts=[
  ['M5 19 22 5 41 10 48 27 33 47 13 43Z','M5 19 27 23 33 47 13 43Z','M5 19 22 5 41 10 27 23Z'],
  ['M4 20 20 9 47 15 48 31 31 44 4 36Z','M4 20 31 27 31 44 4 36Z','M4 20 20 9 47 15 31 27Z'],
  ['M26 2 45 14 45 38 26 50 7 38 7 14Z','M7 14 26 26 26 50 7 38Z','M7 14 26 2 45 14 26 26Z'],
  ['M5 17 16 6 36 6 47 17 26 47Z','M5 17 22 20 26 47Z','M5 17 16 6 36 6 47 17 22 20Z'],
  ['M25 3 Q50 23 44 35 Q37 51 20 47 Q0 40 9 23Z','M25 3 23 34 40 42 Q21 55 9 36 Q2 26 25 3Z','M25 3 23 26 8 29 Q7 20 25 3Z']
];
const hues=[['#76503a','#cf7545','#ffc08a'],['#425468','#809dbb','#e3ecff'],['#245854','#47ae91','#abf8d4'],
  ['#65364d','#c35383','#ffa9c7'],['#42376c','#826bd0','#dcd3ff'],['#855113','#eaa334','#fff2a3'],
  ['#534769','#9686b0','#e7cdff'],['#555b1d','#adbf4b','#f2fba8'],['#1d4576','#417cce','#94d7ff'],['#7f3030','#c85757','#ffc1b4']];
export function gem(index){
  const el=name=>document.createElementNS('http://www.w3.org/2000/svg',name);
  const svg=el('svg');
  svg.setAttribute('viewBox','0 0 52 52');
  svg.setAttribute('aria-hidden','true');
  const colors=hues[index];
  const paths=cuts[index%cuts.length];
  paths.forEach((d,i)=>{
    const path=el('path');path.setAttribute('d',d);path.setAttribute('fill',colors[i]);svg.append(path);
  });
  const edge=el('path');
  edge.setAttribute('d',paths[0]);edge.setAttribute('fill','none');edge.setAttribute('stroke',colors[2]);
  edge.setAttribute('stroke-width','1.1');svg.append(edge);
  return svg;
}
