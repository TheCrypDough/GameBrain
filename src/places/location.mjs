import { StudioError,required } from '../studio-fields.mjs';
import { streetLink } from '../scout/plan.mjs';

export const types={approach:'Approach',outside:'Exterior',door:'Doorway',inside:'Interior',detail:'Detail',plan:'Floor plan'};
export function oneLine(value,label,max){
  const text=required(value,label,max);
  if(/[\u0000-\u001f\u007f-\u009f]/u.test(text))throw new StudioError('Keep '+label.toLowerCase()+' on one line.');
  return text;
}
const numeric=(v,min,max,label,whole=false)=>{
  if(typeof v!=='number'&&(typeof v!=='string'||!/^[-+]?(?:\d{1,3}(?:\.\d{0,15})?|\.\d{1,15})$/u.test(v.trim())))
    throw new StudioError('Enter '+label+' as a number.');
  const n=Number(v);
  if(!Number.isFinite(n)||n<min||n>max||whole&&!Number.isInteger(n))
    throw new StudioError('Choose '+label+' between '+min+' and '+max+'.');
  return n;
};
export function coordinates({latitude,longitude}){
  return {latitude:+numeric(latitude,-90,90,'latitude').toFixed(7),longitude:+numeric(longitude,-180,180,'longitude').toFixed(7)};
}
export function location(fields){
  return {name:oneLine(fields.name,'Place name',96),...coordinates(fields),
    heading:numeric(fields.heading,0,360,'heading',true),pitch:numeric(fields.pitch,-85,85,'tilt',true),
    fov:numeric(fields.fov,25,100,'view angle',true)};
}

export function guideLinks(site){
  const {latitude,longitude}=coordinates(site);
  return {
    earth:'https://earth.google.com/web/search/'+encodeURIComponent(latitude+', '+longitude),
    street:streetLink({latitude,longitude,radius:6371008.8},{...site,east:0,north:0})
  };
}
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function kml(input){
  const {name,latitude,longitude,heading}=location(input);
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Placemark><name>${xml(name)}</name>
    <LookAt><longitude>${longitude}</longitude><latitude>${latitude}</latitude>
      <heading>${heading}</heading><tilt>52</tilt><range>180</range></LookAt>
    <Point><coordinates>${longitude},${latitude},0</coordinates></Point>
  </Placemark>
</kml>\n`;
}
