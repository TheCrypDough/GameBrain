export const practiceRights='Original synthetic practice views for a private camera check.';

export function practiceView(i){
  const angle=(-99+i*8.5)*Math.PI/180;
  const r=2.55+.24*Math.sin(angle*2.5),eye=1.55+.47*Math.cos(angle*2.18);
  return {east:r*Math.sin(angle),north:8.8-r*Math.cos(angle),height:eye,heading:-angle*180/Math.PI,
    pitch:Math.atan2(1.24-eye,r)*180/Math.PI,fov:75};
}

export const markerRights='Synthetic private practice views with AprilTag 36h11. Tag design © 2013–2016 The Regents of The University of Michigan. See Ground markers for the licence.';
export const measuredSet=sources=>sources.length===24&&sources.every(s=>s.credit==='GameBrain'&&s.rights===markerRights);
