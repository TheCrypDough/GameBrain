import {normalized,roleSearch} from '../crew-search.mjs';

// Starting with a person is useful when the creator knows the craft but
// has no idea which other jobs receive their work.
export function collaborations({people,omitted},catalog){
  const crew=new Set(people),skip=new Set(omitted);
  const names=new Map(catalog.people.map(person=>[person.id,person]));
  const leaders=people.filter(id=>names.get(id)?.lead&&!skip.has(id));
  const offers=[];
  for(const work of catalog.workflows){
    const jobs=work.seats.map(r=>r.id);
    if(!work.ids.some(id=>crew.has(id))||jobs.some(id=>skip.has(id)))continue;
    const allowed=[...new Set([work.lead,...leaders])].filter(id=>
      !skip.has(id)&&!jobs.includes(id)&&(id===work.lead&&crew.has(id)||jobs.some(role=>crew.has(role))));
    if(!allowed.length)continue;
    const lead=allowed[0],all=[lead,...jobs];
    const yours=all.filter(id=>crew.has(id)),guests=all.length-yours.length;
    // Do not recommend a workflow that shares only a substitute lead.
    if(!yours.some(id=>work.ids.includes(id)))continue;
    const search=[work.key,work.title,work.group,work.goal,work.terms,
      ...all.map(id=>names.get(id).name+' '+names.get(id).aliases)].join(' ');
    offers.push({work,lead,allowed,yours,guests,search});
  }
  return offers.sort((a,b)=>a.guests-b.guests||b.yours.length-a.yours.length||a.work.title.localeCompare(b.work.title));
}

export function searchOffers(offers,query,person,only){
  const match=roleSearch(query);
  const phrase=normalized(query).trim();
  const fits=offers.filter(r=>(!person||r.yours.includes(person))&&(!only||!r.guests&&r.lead===r.work.lead)&&match(r.search));
  if(!phrase)return fits;
  const direct=r=>Number(normalized(r.work.title+' '+r.work.terms).includes(' '+phrase));
  return fits.sort((a,b)=>direct(b)-direct(a));
}
