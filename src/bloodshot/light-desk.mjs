import {savedColors} from './saved-colors.mjs';
import {offerLight} from '../look/light-channel.mjs';
import {colorCube} from '../look/grade.mjs';
import {matchLight,paintTrial,shotLook} from './shot-color.mjs';

const signed=n=>n>0?'+'+n:String(n);
export function lightDesk(get,refresh,setReel){
  const box=get('adjust'),light=get('light'),warmth=get('warmth');
  const original=get('original'),match=get('match'),save=get('lut'),reset=get('neutral');
  const send=offerLight(get('look'),get('offer'));
  const canvas=document.createElement('canvas');
  const pen=canvas.getContext('2d',{willReadFrequently:true});
  let source,target,image,look,patch,number,bypass=false,clipped=0;
  let version=null;
  const full=get('full');
  full.onchange=()=>{if(version)repaint();};
  const colors=savedColors(get,value=>{version=value;repaint();});
  function clear(){
    version=null;colors.reset();
    source=target=image=look=patch=null;
    canvas.width=canvas.height=1;
    light.value=warmth.value='0';
    bypass=false;clipped=0;
    box.open=false;
    send.clear();
  }
  function prepare(bitmap,id,sameShot){
    image=bitmap;number=id;
    get('subject').textContent='Adjust B · Shot '+id;
    get('advice').textContent=sameShot?'A and B share this shot. A stays original for comparison.':
      'Pick a wall or other surface that stays put. Check the result on a second area.';
  }
  function state(){
    const visible=Boolean(box.open&&look&&!bypass);
    get('level').textContent=signed(light.valueAsNumber);
    get('heat').textContent=signed(warmth.valueAsNumber);
    original.disabled=reset.disabled=!look;
    original.setAttribute('aria-pressed',String(bypass));
    save.disabled=!visible;
    setReel(visible?look.grade:null,version,!!version&&full.checked);
    const settings=box.open&&!bypass?(look?.grade??{light:0,warmth:0}):null;
    send.offer(image,number,settings,version?.id);
    get('caution').textContent=!visible?'':clipped>=.005?
      Math.round(clipped*100)+'% of pixels hit a new color limit. Check shadows and highlights.':'';
    get('subject').textContent=(visible?'Preview on B':'Adjust B')+' · Shot '+number;
    return visible?canvas:null;
  }
  function repaint(){
    if(!image)return;
    const l=light.valueAsNumber,w=warmth.valueAsNumber;
    bypass=false;
    look=version??(l||w?shotLook(l,w):null);
    if(look){
      if(!source){
        const {width,height}=image;
        canvas.width=width;canvas.height=height;
        pen.drawImage(image,0,0);
        source=pen.getImageData(0,0,width,height).data;
        target=pen.createImageData(width,height);
      }
      // Always re-grade the untouched still, even after using several controls.
      clipped=paintTrial(source,target.data,look,version&&full.checked?image.width:0);
      pen.putImageData(target,0,0);
    }
    refresh();
  }
  function select(region){
    patch=matchLight(region);
    match.disabled=patch===null;
    get('limit').textContent=!patch?'Choose a middle tone for a light match.':patch.limited?
      'Large difference. The suggestion stops at '+signed(patch.light)+'.':'';
  }
  light.oninput=warmth.oninput=repaint;
  match.onclick=()=>{if(patch){light.value=patch.light;repaint();}};
  original.onclick=()=>{bypass=!bypass;refresh();};
  reset.onclick=()=>{version=null;colors.reset();light.value=warmth.value='0';repaint();light.focus({preventScroll:true});};
  box.ontoggle=()=>{if(image)refresh();};
  save.onclick=()=>{
    if(save.disabled||!box.open||bypass||!look)return;
    const bytes=new Blob([colorCube(look)],{type:'application/octet-stream'});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(bytes);
    link.download='shot-'+number+(version?'_look-v'+version.version:
      '_light'+signed(look.grade.light)+'_warmth'+signed(look.grade.warmth))+'.cube';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  };
  return {clear,prepare,select,state,pick:colors.use,showOriginal(){bypass=Boolean(look);}};
}
