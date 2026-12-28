import {palettes} from './atlas.mjs';
import {sculpt} from '../levels/sculpt.mjs';

// A miniature of the public terrain. Coordinates and roads follow the
// editable graph. Object names never contain dialogue or creator labels.
export function questSet(data){
  const [sea,,ground,grass,deep,,leaf,sand,rock,roof]=palettes[data.theme];
  const model=sculpt(.55,10,6),{add}=model;
  add('Table','block',rock,10,6,-.36,20.15,12.15,.4);
  add('Terrain','block',grass,10,6,-.1,20,12,.2);
  for(let i=0;i<10;i++)add('Ridgeline','peak',rock,1+i*2,.64,.38,1.8,1.27,.8+i%2*.4);
  add('Lake','drum',sea,1.3,10.6,.02,2.2,2.2,.04);
  for(const edge of data.roads){
    const [x,z]=data.points[edge[0]],[a,b]=data.points[edge[1]],n=Math.ceil(Math.hypot(a-x,b-z)*4);
    for(let j=1;j<n;j++){
      const px=x+(a-x)*j/n,pz=z+(b-z)*j/n;
      add('Roads','drum',sand,px,pz,.048,.2,.2,.06);
    }
  }
  for(const [i,[x,z]] of data.points.entries()){
    const group=['Town','Quarry','Workshop','Camp','Vault','Tower','Pass'][i];
    const post=(dx,dz,h,w,c=roof)=>{
      add(group,'block',sand,x+dx,z+dz,.14+h/2,w,w,h);
      add(group,'block',deep,x+dx,z+dz+w/2,.16+h*.27,w*.24,.02,h*.54);
      add(group,'peak',c,x+dx,z+dz,.14+h+w*.45,w*1.59,w*1.59,w*.94);
    };
    add(group,'drum',ground,x,z,.065,1.9,1.9,.13);
    if(i===1){
      for(let n=0;n<6;n++)add(group,'peak',n%2?rock:sand,x+Math.cos(n)*.42,z+Math.sin(n)*.42,.4,.66,.66,.6+n*.06);
    }else if(i===3){
      add(group,'peak',roof,x-.24,z,.61,1.25,1.25,1);
      add(group,'ball','#ffbb42',x+.57,z+.29,.24,.24,.33,.32,true);
    }else if(i===4||i===6){
      post(-.52,.08,.9,.5);post(.52,.08,.9,.5);
      add(group,'block',rock,x,z,.83,1.1,.36,.29);
      if(i===4)post(0,-.36,1.3,.62);
    }else{
      post(0,0,i===5?1.72:.84,.77);
      if(i===0)post(.5,.42,.5,.42);
      if(i===2)for(const [w,h] of [[.11,1.1],[1.1,.11]])add(group,'block',deep,x,z+.53,.85,w,.12,h);
    }
  }
  for(let j=0;j<92;j++){
    const x=1+(j*37%179)/10,z=1.3+(j*43%95)/10;
    if(data.points.some(([a,b])=>Math.hypot(a-x,b-z)<1.4)||x<2.5&&z>9)continue;
    const blocked=data.roads.some(edge=>{
      const [a,b]=data.points[edge[0]],[u,v]=data.points[edge[1]];
      const fraction=Math.max(0,Math.min(1,((x-a)*(u-a)+(z-b)*(v-b))/((u-a)**2+(v-b)**2)));
      return Math.hypot(x-a-(u-a)*fraction,z-b-(v-b)*fraction)<.4;
    });
    if(!blocked)add('Trees','peak',j%2?leaf:deep,x,z,.39,.6,.6,.8);
  }
  const {bytes,height}=model.finish();
  return {bytes,placement:{x:0,y:0,z:-310,height:Math.max(20,Math.round(height*.58))}};
}
