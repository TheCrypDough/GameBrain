// Keep an in-progress assignment or review intact. The same form also
// works as a full page with scripts disabled. Fetch only on a creator click.
for (const form of document.querySelectorAll('.plan-limits')) {
  const button=form.querySelector('button');
  const output=form.querySelector('[data-limits]');
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (button.getAttribute('aria-disabled')==='true') return;
    button.setAttribute('aria-disabled','true');
    output.textContent='Checking plan limits…';
    try {
      const response=await fetch(form.action,{method:'POST',body:new URLSearchParams(new FormData(form)),
        mode:'same-origin',cache:'no-store',redirect:'error'});
      if (response.status===409) {
        output.textContent='Check the active account and refresh models after any current task finishes.';
        return;
      }
      if (!response.ok) throw new Error();
      const doc=new DOMParser().parseFromString(await response.text(),'text/html');
      const card=doc.getElementById(form.closest('article').id);
      const result=card?.querySelector('[data-limits]');
      if (!result?.textContent.trim()) throw new Error();
      output.replaceChildren(...result.childNodes);
    } catch {
      output.textContent='Could not check limits. Open the signed-in client on the Studio host.';
    } finally {
      button.removeAttribute('aria-disabled');
    }
  });
}
