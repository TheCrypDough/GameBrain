const root=document.querySelector('[data-places]');
const {path}=root.dataset;
const by=k=>root.querySelector('[data-'+k+']');
const line=(tag,text)=>{
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
};
function link(title,url){
  const a=line('a',title+' ↗');
  a.href=url;a.target='_blank';a.rel='noreferrer';
  return a;
}
async function send(op,fields){
  const r=await fetch(path+'/'+op,{method:'POST',body:new URLSearchParams(fields),redirect:'error'});
  if(!r.headers.get('Content-Type')?.includes('application/json'))throw new Error('Reopen the place and sign in again.');
  const data=await r.json();
  if(!r.ok)throw new Error(data.error||'Check the search and try again.');
  return data;
}
async function waitFor(section,notice,message,fn){
  if(section.hasAttribute('aria-busy'))return;
  section.setAttribute('aria-busy','true');
  const buttons=[...section.querySelectorAll('button:enabled')];
  buttons.forEach(b=>b.disabled=true);
  notice.textContent=message;
  try{await fn();}
  catch(e){notice.textContent=e instanceof TypeError?'Studio could not be reached. Try again.':e.message;}
  finally{
    section.removeAttribute('aria-busy');
    buttons.forEach(b=>b.disabled=false);
  }
}
function places(){
  const form=by('site-form'),start=by('lookup'),matches=by('matches');
  const status=by('lookup-state'),fields=form.elements;
  function fill(data){
    for(const key of ['latitude','longitude','name','heading','pitch','fov','token'])
      if(data[key]!==undefined)fields.namedItem(key).value=data[key];
    by('known').textContent=data.token?'Approximate location from Wikidata. Check the position and choose where to look.':
      'From your Location scout stop. Name this view before saving.';
    by('new-place').open=true;
    fields.namedItem('name').focus();
  }
  if(location.hash.startsWith('#scout=')){
    const point=location.hash.slice(7).split(',').map(Number);
    if(point.length===5&&point.every(Number.isFinite)){
      const [latitude,longitude,heading,pitch,fov]=point;
      fill({latitude,longitude,heading,pitch,fov});
    }
    history.replaceState(null,'',path);
  }
  for(const key of ['latitude','longitude'])fields.namedItem(key).addEventListener('input',()=>{
    fields.namedItem('token').value='';
    by('known').textContent='Using your edited coordinates.';
  });
  start.addEventListener('submit',event=>{
    event.preventDefault();
    waitFor(start.parentElement,status,'Looking for public places…',async()=>{
      const data=await send('lookup',{words:start.elements.words.value});
      matches.replaceChildren();
      status.textContent=data.length?'Choose the right place.':'No place found. Try another name or enter coordinates.';
      for(const v of data){
        const button=line('button',v.name);
        button.append(line('span',v.description||v.qid));
        button.addEventListener('click',()=>waitFor(start.parentElement,status,'Checking the coordinates…',async()=>{
          fill(await send('point',{token:v.token}));
          status.textContent='Check the coordinates before saving.';
        }));
        matches.append(button);
      }
    });
  });
}

async function afterSave(card,box,key){
  const saved=line('strong','Saved privately');
  const jump=line('a','See saved image →');
  jump.href=path+'#image-'+key;
  box.replaceWith(saved,jump);
  jump.focus({preventScroll:true});
  try{
    const r=await fetch(path,{redirect:'error',cache:'no-store'});
    if(!r.ok)throw new Error();
    const fresh=new DOMParser().parseFromString(await r.text(),'text/html').querySelector('[data-places]');
    if(!fresh?.querySelector('#image-'+key))throw new Error();
    // Leave search results and other in-progress forms in place.
    const old=root.querySelector('#pictures .pl-gallery');
    if(old){
      const image=fresh.querySelector('#image-'+key);
      if(!root.querySelector('#image-'+key))old.prepend(image);
    }else root.querySelector('#pictures').replaceWith(fresh.querySelector('#pictures'));
    for(const selector of ['.pl-progress','.pl-jumps a[href="#pictures"]','#pictures h2'])
      root.querySelector(selector).replaceWith(fresh.querySelector(selector));
  }catch{
    jump.textContent='Reload to see saved image →';
    jump.addEventListener('click',event=>{event.preventDefault();location.reload();});
  }
  card.classList.add('pl-kept');
}
function result(item){
  const card=document.createElement('article');
  card.className='pl-photo';
  if(item.preview){
    const img=new Image();
    img.alt=item.title;img.loading='lazy';
    img.addEventListener('error',()=>img.replaceWith(line('p','Check the picture on Commons.')));
    img.src=path+'/thumbnail/'+item.token;
    card.append(img);
  }
  card.append(line('small',(item.license||'Check terms')+' · '+item.width+' × '+item.height),
    line('h3',item.title),line('p',item.artist||'Credit unknown'),link('Review original',item.source));
  if(item.restrictions)card.append(line('p','Check '+item.restrictions));
  if(!item.importable){card.append(line('p',item.explanation));return card;}
  const box=document.createElement('details');
  box.append(line('summary','Review & keep'));
  if(item.licenseUrl)box.append(link('License',item.licenseUrl));
  for(const note of new Set([item.terms,item.credit,item.attribution]))if(note)box.append(line('p',note));
  box.append(by('selection').content.cloneNode(true));
  const form=box.querySelector('form');
  if(form){
    form.elements.credit.value=item.artist;
    form.addEventListener('submit',event=>{
      event.preventDefault();
      waitFor(form,form.querySelector('[role=status]'),'Checking the original and terms…',async()=>{
        const saved=await send('collect',{token:item.token,...Object.fromEntries(new FormData(form))});
        await afterSave(card,box,saved.key);
      });
    });
  }
  card.append(box);
  return card;
}
function photographs(){
  by('open-add')?.addEventListener('click',()=>{by('place-add').open=true;});
  if(location.hash==='#own'&&by('place-add'))by('place-add').open=true;
  if(!by('around'))return;
  const list=by('results'),status=by('search-state'),fallback=by('fallback');
  for(const [name,mode] of [['around','near'],['keywords','words']]){
    const form=by(name);
    form.addEventListener('submit',event=>{
      event.preventDefault();
      const words=mode==='words'?form.elements.words.value:'';
      waitFor(form.parentElement,status,'Looking for images on Commons…',async()=>{
        fallback.hidden=!words;
        if(words)fallback.href='https://commons.wikimedia.org/w/index.php?'+new URLSearchParams({
          title:'Special:MediaSearch',type:'image',search:words
        });
        const data=await send('search',{mode,radius:mode==='near'?form.elements.radius.value:'',words});
        list.replaceChildren(...data.map(result));
        status.textContent=data.length?
          data.length+' results. Check where each photograph was taken.':
          'No supported photos in these results. Try a wider radius, a local name or a room name.';
      });
    });
  }
}
if(by('lookup'))places();
else photographs();
