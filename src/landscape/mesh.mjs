import {snowAt} from './plan.mjs';
import * as T from '../cast/three.module.js';

const attr=(geometry,key,values,size)=>geometry.setAttribute(key,new T.Float32BufferAttribute(values,size));
export function relief(grid){
  const {samples,step,heights}=grid;
  // Extend the exact square into a progressively coarser background for the horizon.
  const pad=36,width=samples+2*pad,edge=(samples-1)*.5;
  const geometry=new T.PlaneGeometry(1,1,width-1,width-1);
  const axis=Array.from({length:width},(_,i)=>{
    const cell=i-pad-edge,extra=Math.max(0,Math.abs(cell)-edge);
    return step*cell+Math.sign(cell)*extra**2*.56;
  });
  const p=geometry.attributes.position,detail=new Float32Array(p.count);
  for(let i=0;i<p.count;i++){
    const c=i%width,r=Math.floor(i/width),x=axis[c],z=axis[r];
    const inner=c>=pad&&c<width-pad&&r>=pad&&r<width-pad;
    const h=inner?heights[(r-pad)*samples+c-pad]:grid.beyond(x,-z);
    p.setXYZ(i,x,h,z);
    detail[i]=.47+.21*Math.sin(x*.132+Math.cos(z*.22))+.14*Math.cos(z*.27)+.11*Math.sin(.68*x+.8*z);
  }
  attr(geometry,'detail',detail,1);
  attr(geometry,'shade',new Float32Array(p.count).fill(1),1);
  geometry.userData.dim={width,pad};
  geometry.computeVertexNormals();
  return geometry;
}

// Project the crown along the sun direction to keep even the smallest trees grounded.
export function shadows(terrain,grid,plants,sun){
  const shade=terrain.attributes.shade,{width,pad}=terrain.userData.dim;
  const values=shade.array;
  values.fill(1);
  const mid=pad+(grid.samples-1)*.5,step=grid.step;
  for(const [kind,x,y,,h] of plants){
    const size=h*(kind===2?.76:.39);
    const radius=Math.ceil(size/step)+1;
    for(let k=0;k<6;k++){
      const t=k/6;
      const cx=mid+(x-t*h*sun.x/sun.y)/step,cy=mid+(-y-t*h*sun.z/sun.y)/step;
      const ix=Math.round(cx),iy=Math.round(cy);
      for(let j=iy-radius;j<=iy+radius;j++)for(let i=ix-radius;i<=ix+radius;i++){
        if(i<0||i>=width||j<0||j>=width)continue;
        const strength=(.46-.18*t)*Math.max(0,1-((j-cy)**2+(i-cx)**2)/(1+size/step)**2);
        const index=j*width+i;
        values[index]=Math.min(values[index],1-strength);
      }
    }
  }
  shade.needsUpdate=true;
}

export function woodland(plants){
  const vertices=[],colors=[],stretch=[],roots=[];
  const spike=new T.ConeGeometry(1,1,6).toNonIndexed();
  const trunk=new T.CylinderGeometry(.76,1,1,5,1,true).toNonIndexed();
  const crown=new T.IcosahedronGeometry(1);
  for(const [kind,east,north,y,h,r] of plants){
    const cos=Math.cos(r),sin=Math.sin(r),tint=.93+.13*cos;
    function part(shape,up,width,height,red,green,blue){
      const p=shape.attributes.position;
      for(let i=0;i<p.count;i++){
        const dx=p.getX(i)*width,dz=p.getZ(i)*width;
        const reach=up+p.getY(i)*height;
        vertices.push(east+h*(cos*dx-sin*dz),y+h*reach,-north+h*(cos*dz+sin*dx));
        const light=tint*(.78+.24*reach);
        colors.push(light*red,light*green,light*blue);
        stretch.push(h*reach*reach);
        roots.push(east,north);
      }
    }
    if(kind!==2)part(trunk,.25,.035,.55,.45,.29,.16);
    if(kind===0){
      part(spike,.48,.24,.59,.08,.33,.27);
      part(spike,.66,.21,.51,.12,.39,.30);
      part(spike,.82,.15,.40,.23,.53,.35);
    }else if(kind===1){
      part(crown,.69,.32,.34,.25+.12*cos,.56,.27);
      part(crown,.84,.22,.24,.50+.15*sin,.66,.28);
    }else part(crown,.43,.71,.58,.61,.62,.21);
  }
  spike.dispose();trunk.dispose();crown.dispose();
  const geo=new T.BufferGeometry();
  attr(geo,'position',vertices,3);
  attr(geo,'color',colors,3);
  attr(geo,'reach',stretch,1);
  attr(geo,'root',roots,2);
  geo.computeVertexNormals();
  return geo;
}

// The same seeds and clock drive playback, scrubbing and offline openings.
// Wrap a world-space volume around the moving lens. Flakes at its boundary
// fade away before wrapping, so the field never follows a camera pan.
export function snowfall(){
  const geometry=new T.BufferGeometry();
  const uniforms={shift:{value:new T.Vector3()},wind:{value:new T.Vector2()},
    clock:{value:0},density:{value:0},pixels:{value:0},lightLevel:{value:1}};
  const material=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 flake;
      uniform vec3 shift;
      uniform vec2 wind;
      uniform float clock,density,pixels;
      varying float alpha;
      void main(){
        float phase=flake.x*6.2831853;
        float t=phase+clock*(.88+.72*flake.y);
        vec3 p=position+shift;
        p.xz+=wind*(.24+.25*flake.y)+vec2(sin(t),cos(1.35*t))*.19;
        p.y+=.08*cos(1.63*t)-clock*(.76+.91*flake.z);
        vec3 ray=mod(p-cameraPosition+22.,44.)-22.;
        float d=length(ray);
        float weight=smoothstep(flake.x*.86,flake.x*.86+.14,density);
        alpha=weight*smoothstep(.6,2.8,d)*(1.-smoothstep(13.,22.,d))*(.56+.36*flake.z);
        vec4 eye=viewMatrix*vec4(cameraPosition+ray,1.);
        gl_Position=projectionMatrix*eye;
        float size=(.024+.05*flake.y)*(.92+.08*cos(t*2.));
        gl_PointSize=clamp(pixels*size*projectionMatrix[1][1]/max(.1,-eye.z),1.15,18.);
      }`,
    fragmentShader:`
      uniform float lightLevel;
      varying float alpha;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(vec3(.93,.97,1.)*lightLevel,alpha*(1.-smoothstep(.18,.50,r)));
      }`
  });
  const points=new T.Points(geometry,material);
  points.frustumCulled=false;
  points.visible=false;
  return {points,update(plan,state,height,energy){
    const density=snowAt(plan,state.time);
    points.visible=density>0;
    if(!points.visible)return;
    if(!geometry.attributes.position){
      let key=9143;
      const next=()=>((key=(Math.imul(key,1664525)+1013904223)>>>0)/4294967296);
      const seeds=[],flakes=[];
      for(let i=0;i<12288;i++){
        seeds.push(44*next(),44*next(),44*next());
        flakes.push(next(),next(),next());
      }
      attr(geometry,'position',seeds,3);
      attr(geometry,'flake',flakes,3);
    }
    const seed=plan.profile.seed;
    uniforms.shift.value.set(seed%41,seed%37,seed%31);
    uniforms.wind.value.set(state.windDriftEast,-state.windDriftNorth);
    uniforms.clock.value=state.time;
    uniforms.density.value=density;
    uniforms.pixels.value=height*.5;
    uniforms.lightLevel.value=.68+.32*energy;
  }};
}

export function rainfall(){
  const p=[];
  for(let i=0;i<2200;i++){
    const x=80*((i*137%2213)/2213-.5),y=62*((i*701%2213)/2213-.5),z=80*((i*349%2213)/2213-.5);
    p.push(x,y,z,x,y-1.12,z);
  }
  const geometry=new T.BufferGeometry();
  attr(geometry,'position',p,3);
  const material=new T.LineBasicMaterial({transparent:true,opacity:.5,color:0xc5eeff,depthWrite:false});
  const lines=new T.LineSegments(geometry,material);
  lines.frustumCulled=false;
  const coords=geometry.attributes.position;
  return {lines,update(camera,state){
    lines.visible=state.rain>0;
    if(!lines.visible)return;
    lines.position.copy(camera.position);
    material.opacity=Math.min(.52,state.rain/105);
    const mod=(v,side)=>v-Math.floor(v/side+.5)*side;
    for(let i=0;i<p.length;i+=6){
      const x=mod(p[i]+state.windDriftEast*.42,80),y=mod(p[i+1]-state.time*19,62);
      const z=mod(p[i+2]-state.windDriftNorth*.42,80);
      coords.setXYZ(i/3,x,y,z);
      coords.setXYZ(i/3+1,x+state.windEast*.022,y-1.12,z-state.windNorth*.022);
    }
    coords.needsUpdate=true;
  }};
}
