import { mesh } from './mesh.mjs';
import { random, road, floorAt } from './plan.mjs';

export const palettes = {
  port: { walls:[0xe6ae78,0xf7dfb6,0xb4d5c0,0xe7835f,0xe6d8ad,0xecac8b,0x98c5cf],
    roofs:[0xa04435,0xcf5432,0x9d4b35,0xbf6243], trim:0x276467, wood:0x693d30, canopy:0xe34b27 },
  spice: { walls:[0xf2be6e,0xd26953,0xe89557,0xec9a80,0xe3ba82,0xac726b,0xf0c989],
    roofs:[0x695d7d,0x964638,0xa3463c,0x367477], trim:0x272d4c, wood:0x682f32, canopy:0x176475 },
  jade: { walls:[0xece6cf,0xb1c8cd,0xdebe91,0x9bb9be,0xe1ba9a,0xa0d1b2,0xf0efe1],
    roofs:[0x286764,0x329490,0x346367,0x32525e], trim:0x83332f, wood:0x5d332d, canopy:0xc53024 }
};
const gold=0xf2b140, rail=0x352939, chalk=0xffebc5, red=0xb52d21;
const warm=0xffd58b;
const wing=0x547759;

function house(set,lot,p) {
  const {side,d,x,y,depth,size,floors,paint,front,id,shop}=lot;
  const night=set.config.time==='blue';
  const base=mesh(id+' · House','mass',id), trim=mesh(id+' · Joinery','detail',id);
  const rng=random(set.config.seed*59+lot.d+(side+1));
  const H=3.45+(floors-1)*2.92, top=y+H, width=size;
  const tile=p.roofs[lot.roof], tint=p.walls[paint];
  const band=(at,thick,out,color,strip='plaster')=>trim.box(x,y+at,d,depth+out,thick,size+out,color,strip);
  const outward=s=>front-side*s;
  const panel=(u,v,out,w,h,thick,color,strip='timber')=>trim.box(outward(out),v+y,d+u,thick,h,w,color,strip);
  const rod=(u,v,o,du,dv,od,r,color)=>trim.beam([outward(o),v+y,d+u],[outward(od),dv+y,d+du],r,color);
  base.box(x,y+(H-1.5)*.5,d,depth,H+1.5,size,tint);
  base.box(x,top+.28,d,depth+.65,.56,size+.54,tile,'tile');
  band(.1,.56,.14,0x826456,'cobbles');
  band(3.29,.22,.3,chalk);
  for (const edge of [-1,1]) {
    panel(edge*(width*.5-.15),H/2,.06,.26,H,.15,chalk,'plaster');
    panel(edge*(width*.5-.15),1.52,.19,.28,3.08,.24,p.wood);
  }
  for(let i=0;i<5;i++) trim.box(x,top+.58+i*.26,d,depth+.5-i*.77,.31,width+.34,tile,'tile');
  band(H-.15,.2,.36,p.wood,'timber');
  band(H+.03,.23,.57,chalk);
  // The same window and shutter kit fits either street frontage.
  function window(u,v,lit,shutters=true) {
    panel(u,v,.05,1.44,1.95,.18,chalk,'plaster');
    panel(u,v,.155,1.2,1.74,.12,rail);
    panel(u,v,.227,.98,1.46,.08,lit?warm:0x345466,lit?'lamp':'metal');
    panel(u,v,.28,.061,1.53,.06,p.wood);
    panel(u,v+.12,.28,.98,.06,.06,p.wood);
    panel(u,v-.94,.19,1.6,.14,.5,chalk,'plaster');
    if(shutters) for (const s of [-1,1]) {
      panel(u+s*.993,v,.13,.48,1.67,.16,p.trim);
      for(let j=0;j<3;j++)panel(u+s*.993,v+.49-j*.51,.218,.46,.058,.05,0x283c47);
    }
  }
  for(let floor=1;floor<floors;floor++) {
    const level=3.42+(floor-1)*2.92;
    for(const station of [-2.17,0,2.17]) {
      window(station,level+1.38,rng()<(night?.85:.36),station===0||floor===1);
      const endX=x+station*.77;
      trim.box(endX,y+level+1.4,d-width/2-.01,1.09,1.6,.14,p.trim);
      trim.box(endX,y+level+1.4,d-width/2-.102,.85,1.14,.06,rng()<.44?warm:0x253a50,'lamp');
      trim.box(endX,y+level+1.4,d-width/2-.156,.08,1.17,.05,p.wood);
    }
    if(floor===1&&lot.balcony) {
      panel(0,level+.32,.56,5.7,.19,1.1,p.wood);
      panel(0,level+1.23,1.08,5.7,.09,.095,rail,'metal');
      for(let i=-7;i<=7;i++) panel(i*.395,level+.81,1.08,.042,.86,.042,rail,'metal');
      for(let i=-2;i<=2;i++) rod(i*1.27,level-.2,.1,i*1.27,level+.25,1,.085,p.wood);
      for(const edge of [-1,1]) {
        panel(edge*1.65,level+.48,1.15,1.5,.29,.38,0x955039);
        for(let i=0;i<6;i++) {
          const x=outward(1.14),z=d+edge*1.65+(i-2.5)*.23;
          trim.drum(x,y+level+.54,z,.21,.09,.3,wing,'leaf',5);
          trim.drum(x,y+level+.73,z,.111,.06,.17,i%2 ? 0xd44752:0xfb918c,'silk',5);
        }
      }
    }
  }

  const door=shop%2===0?-1.75:1.75;
  panel(door,1.36,.09,1.76,2.82,.21,chalk,'plaster');
  panel(door,1.3,.21,1.48,2.66,.14,rail);
  panel(door,1.26,.29,1.28,2.51,.08,p.trim);
  panel(door,1.79,.35,.92,.94,.055,night?warm:0x477784,night?'lamp':'metal');
  panel(door,1.8,.385,.05,.95,.031,p.wood);
  panel(door,.7,.355,1,.7,.05,p.trim);
  panel(door+.43,1.05,.43,.15,.15,.12,gold,'metal');
  panel(door,.075,.38,1.82,.16,.85,0xbc9379,'cobbles');
  panel(-door*.72,1.57,.091,3.55,2.31,.2,p.wood);
  panel(-door*.72,1.66,.22,3.22,1.9,.12,night?0xffc36b:0x944f32,'lamp');
  for(let i=-1;i<=1;i++) panel(-door*.72+1.11*i,1.64,.3,.085,2.13,.08,p.wood);
  panel(-door*.72,.53,.375,3.72,.14,.66,p.wood);
  for(let i=0;i<10;i++) {
    const u=d-door*.72+(i-4.5)*.315;
    trim.drum(outward(.423),y+.61,u,.119,.096,.13+.37*rng(),[gold,p.trim,red,0xf0ca84][(i+shop)%4],'silk',6);
  }
  if(lot.awning) for(let i=0;i<9;i++) {
    const u=d-door*.72+(i-4.5)*.44;
    const paint=i%2===0?(shop===0?p.trim:p.canopy):chalk;
    const a=outward(.08),b=outward(1.35);
    trim.face([b,y+2.32,u],[b,y+2.32,u+.44],[a,y+2.92,u+.44],[a,y+2.92,u],paint,'silk');
    trim.box(b,y+2.24,u+.22,.05,.19,.44,paint,'silk');
  }
  // Projecting shop sign, each trade has a different colored inlay.
  rod(door,3,.2,door,3,1.48,.052,rail);
  panel(door,2.52,.94,.13,.81,.9,p.wood);
  for (const k of [-1,1]) {
    panel(door+k*.079,2.51,.94,.038,.65,.76,[p.trim,p.canopy,0x986735,0x224255][shop],'silk');
    const glyph=[ // Anchor, diamond, bowl and sun.
      [[0,-.2,0,.22],[-.22,-.04,0,-.2],[0,-.2,.22,-.04],[-.13,.12,.13,.12]],
      [[-.23,0,0,.22],[0,.22,.23,0],[.23,0,0,-.22],[0,-.22,-.23,0]],
      [[-.23,.06,.23,.06],[-.23,.06,-.13,-.15],[-.13,-.15,.13,-.15],[.13,-.15,.23,.06],[0,.14,.055,.23]],
      [[-.24,0,.24,0],[0,-.22,0,.22],[-.17,-.16,.17,.16],[.17,-.16,-.17,.16]]
    ][shop];
    for (const [a,b,c,e] of glyph) rod(door+k*.116,2.51+b,.94+a,door+k*.116,2.51+e,.94+c,.031,gold);
  }
  if(rng()<.83) {
    trim.box(x+.895,top+1.5,d+1.12,.74,2.53,.73,tint);
    trim.box(x+.895,top+2.7,d+1.12,.96,.18,.92,0x644139,'tile');
  }
  return [...base.bundle(),...trim.bundle()];
}

function lane(set) {
  const ground=mesh('Quay and cartway','terrain'), stripe=mesh('Kerbs and banding');
  const half=set.config.width/2;
  for(let n=-16;n<152;n++) {
    const a=n/2,b=(n+1)/2, x=road(set,a),u=road(set,b),h=floorAt(set,a),k=floorAt(set,b);
    const strip=(o,left,right,lift,color,finish)=>o.face([x+left,h+lift,a],[x+right,h+lift,a],
      [u+right,k+lift,b],[u+left,k+lift,b],color,finish);
    strip(ground,-half,half,0,0xbb9b81,'cobbles');
    for(const side of [-1,1]) {
      strip(ground,side*half,side*(half+2.8),.03,0xcfb595,'cobbles');
      strip(ground,side*(half+2.8),side*24,0,0xb3937f,'cobbles');
      for(const t of [half,half+2.8]) {
        const i=x+side*t,j=u+side*t;
        ground.face([i,h-.06,a],[j,k-.06,b],[j,k+.034,b],[i,h+.034,a],0x87624e,'cobbles');
      }
      if (b<=55) ground.face([x+side*24,h,a],[side*39,h,a],[side*39,k,b],[u+side*24,k,b],0xab845e,'cobbles');
      for(const [o,l,tint] of [[-.34,.1,0x7a6159],[-.28,.025,0xe7c99e],[0,.22,n%2?0xe8cfb3:0xe3c9a9]]) {
        strip(stripe,side*(half+o),side*(half+o+l),o<0?.017:.05,tint,'cobbles');
      }
      ground.face([x+side*24,-3,a],[u+side*24,-3,b],[u+side*24,k,b],[x+side*24,h,a],0x8d6959,'cobbles');
    }
  }
  ground.box(0,set.config.rise/2-1.6,76.1,48,set.config.rise+3.2,.2,0x976755,'cobbles');
  for(const s of [-1,1]) {
    ground.box(s*14,set.config.rise+.52,74,18,1,1.1,0xdbbf96);
    ground.box(s*14,set.config.rise+1.05,74,18,.13,1.4,0x984735,'tile');
  }
  return [...ground.bundle(),...stripe.bundle()];
}

function tower(set,p) {
  const { d, y }=set.tower;
  const block=mesh('01 · Beacon','landmark'), trim=mesh('02 · Lantern room');
  const ring=(height,foot,head,rise,tint,band)=>block.drum(0,y+height,d,foot,head,rise,tint,band,12);
  ring(-.6,3.5,3.24,1.52,chalk,'cobbles');
  ring(.91,2.77,2.36,4.5,0xffe9bd,'plaster');
  ring(5.4,2.37,2.15,2.2,red,'tile');
  ring(7.59,2.17,1.78,4.1,0xffe9bd,'plaster');
  ring(11.68,2.42,2.44,.47,p.trim,'metal');
  ring(12.14,1.48,1.48,2.14,0xffd27a,'lamp');
  ring(14.26,2.16,.12,2.3,red,'tile');
  trim.drum(0,y+16.4,d,.14,.12,1.2,gold,'metal',8);
  trim.drum(0,y+17.56,d,.3,.19,.32,gold,'lamp',8);
  trim.box(0,y+2,d-2.65,1.86,2.77,.36,p.trim);
  trim.box(0,y+2,d-2.91,1.39,2.48,.25,0x503532,'timber');
  trim.box(0,y+2.86,d-3.1,.99,.2,.2,warm,'lamp');
  for(let i=0;i<4;i++) trim.box(0,y+.12+.24*i,d-4.38+.37*i,2.82-i*.13,.24,.41,chalk,'cobbles');
  for(let i=0;i<12;i++) {
    const angle=(i+.5)*Math.PI/6, cx=Math.cos(angle),cz=Math.sin(angle);
    trim.drum(cx*1.49,y+12.16,d+cz*1.49,.065,.065,2.16,p.trim,'metal',6);
    trim.drum(cx*2.27,y+12,d+cz*2.27,.045,.045,.98,rail,'metal',4);
    for(const h of [12.58,12.98])trim.beam([cx*2.27,y+h,d+cz*2.27],
      [Math.cos(angle+Math.PI/6)*2.27,y+h,d+Math.sin(angle+Math.PI/6)*2.27],.034,rail);
  }
  for(const [h,r] of [[9.44,1.89],[4.14,2.34]]) {
    trim.box(0,y+h,d-r,.81,1.4,.4,p.trim);
    trim.box(0,y+h,d-r-.24,.48,1,.1,warm,'lamp');
  }
  return [...block.bundle(),...trim.bundle()];
}

function dressing(set,p) {
  const group=mesh('Strings of light');
  const lit=set.config.time==='blue';
  const rng=random(45+set.config.seed), half=set.config.width/2;
  const positions=[];
  for(let i=0;i<7;i++) {
    const a=set.lots[i*2],b=set.lots[i*2+1], count=Math.ceil((b.front-a.front)/1.0);
    const wire=q=>{
      const k=q/count, x=a.front+(b.front-a.front)*k;
      return [x,a.y+6.5+.44*(i%3)-1.63*Math.sin(Math.PI*k),a.d+2.5-4*k];
    };
    for(let k=0;k<count;k++) {
      const [x,y,d]=wire(k+.5);
      group.beam(wire(k),wire(k+1),.021,rail);
      if(k%3===1) {
        group.drum(x,y-.13,d,.06,.054,.14,rail,'metal',4);
        group.drum(x,y-.56,d,.121,.186,.43,lit?0xffd477:0xff8b36,'lamp',8);
        group.drum(x,y-.57,d,.14,.13,.095,red,'silk',8);
        group.drum(x,y-.79,d,.034,.045,.25,gold,'silk',4);
        positions.push([x,y-.38,32-d]);
      } else {
        const color=[p.trim,p.canopy,gold,0xffd79a][Math.floor(rng()*4)];
        const size=.44+.26*rng();
        group.face([x-.027,y-size,d+.11],[x+.016,y-size,d+.11],[x+.232,y,d-.06],[x-.232,y,d+.06],color,'silk');
      }
    }
  }
  for(const side of [-1,1]) for(const d of [0,8,16,24,32,40,48,56,60,64,68,72]) {
    const x=road(set,d)+side*(half+(d>56?5.74:4.78)), y=floorAt(set,d);
    const h=d<56?5+rng()*3:4+rng()*3;
    group.drum(x,y-.3,d,.26,.15,h*.84,p.wood,'timber',7);
    for(let i=0;i<6;i++) {
      const a=i*2.4, r=.4+rng()*1.1;
      const u=x+Math.sin(a)*r*.67, v=d+Math.cos(a)*r*.67,t=y+h*.65+rng()*1.45;
      const leaf=[0x355b48,0x39645c,0x65845c,0x799756,0x6a8550,0x7f904f][i];
      group.drum(u,t,v,.37,.78,r,leaf,'leaf',6,a);
      group.drum(u,t+r,v,.78,.14,r,leaf,'leaf',6,a);
    }
    if(d>56) group.drum(x,y-.1,d,.84,.93,.77,0xba553c,'tile',10);
  }
  return {objects:group.bundle(),positions};
}

function goods(set,p) {
  const group=mesh('Market goods');
  const rng=random(set.config.seed*723);
  for (const {x,d,kind} of set.props) {
    const y=floorAt(set,d)+.02;
    const ring=(h,r,s,l,color,finish='timber')=>group.drum(x,y+h,d,r,s,l,color,finish,8);
    if (kind==='fruit') {
      group.box(x,y+.27,d,.57,.68,.61,p.wood,'timber');
      for(let i=0;i<4;i++)group.box(x,y+.15*i+.21,d,.65,.097,.67,0xbc7544,'timber');
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
        group.drum(x+.208*i,y+.68+.099*rng(),d+j*.205,.108,.07,.157,i===0?gold:0xcf3c18,'silk',7);
    } else if(kind==='barrel') {
      ring(-.055,.31,.413,.53,0x9a5a37);
      ring(.474,.413,.33,.46,0x925337);
      for(const h of [.13,.415,.8])ring(h,h===.415?.417:.368,h===.415?.42:.37,.06,0x372739,'metal');
      ring(.91,.32,.35,.08,p.trim);
    } else {
      ring(-.042,.227,.397,.55,0xaa4f35,'tile');
      ring(.491,.427,.432,.095,0xcd774e,'tile');
      ring(.557,.412,.413,.047,0x734635);
      const citrus=kind==='citrus', shift=citrus?.72:0;
      if(citrus)ring(.55,.075,.035,1,p.wood);
      for(let j=0;j<7;j++) {
        const a=j*Math.PI*2/7;
        const u=x+Math.cos(a)*.247,v=d+Math.sin(a)*.247,f=shift+.55+.21*rng();
        group.drum(u,y+f-.132,v,.135,.253,.38,0x426448,'leaf',5);
        group.drum(u,y+f+.23,v,.253,.052,.33,0x88a549,'leaf',5);
        group.drum(x+.42*Math.cos(a),y+f+.151,d+.42*Math.sin(a),.074,.068,.13,citrus?0xff8b12:0xf6526b,'lamp',6);
      }
    }
  }
  return group.bundle();
}

function skyline(set,p) {
  const far=mesh('Outer terraces','distance');
  const rng=random(198+set.config.seed);
  for(const side of [-1,1]) for(let i=0;i<24;i++) {
    const d=-3+(i%8)*7.25,x=side*(22.8+Math.floor(i/8)*6.17+.52*rng()),h=5+rng()*12;
    const tint=p.walls[Math.floor(rng()*7)],roof=p.roofs[Math.floor(rng()*4)];
    far.box(x,h/2-3,d,5,h+6,6,tint);
    far.box(x,h,d,5.63,.54,6.5,roof,'tile');
    far.box(x,h+.54,d,4.6,.61,5.6,roof,'tile');
    for(let j=0;j<3;j++)far.box(x+1.49*(j-1),h-1.52,d-3.026,.8,1.16,.07,p.trim);
  }
  for(let i=0;i<32;i++) {
    const x=-240+i*16,d=175+rng()*95,r=22+rng()*27;
    far.drum(x,-9,d,r,.72,12+rng()*26,0x547589,'leaf',7);
  }
  return far.bundle();
}

export function assemble(set) {
  const p=palettes[set.config.pack];
  const { objects,positions }=dressing(set,p);
  return { items:[...lane(set),...set.lots.flatMap(lot=>house(set,lot,p)),...tower(set,p),...goods(set,p),...objects,...skyline(set,p)],
    glints:positions };
}
