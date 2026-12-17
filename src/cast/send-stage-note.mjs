// Keep unsent observations intact on a rejected form or interrupted reply.
export function submitReview(form, field, status, setLocked, ready) {
  let pending=false, leaving=false;
  function lock(value) {
    pending=value;
    setLocked(value);
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (pending || !ready()) return;
    if (!field.value.trim()) {
      status.textContent='Write a short observation before asking the crew.';
      field.focus();
      return;
    }
    const body=new URLSearchParams(new FormData(form));
    lock(true);
    status.textContent='Saving your review…';
    try {
      const response=await fetch(location.pathname,{
        method:'POST',body,mode:'same-origin',redirect:'error',headers:{Accept:'application/json'},
        signal:AbortSignal.timeout?.(30000)
      });
      if (response.status===401) {
        status.textContent='Your note is still here. Sign in to Studio in another tab and try again.';
        return;
      }
      if (response.status===409) {
        status.textContent='Studio settings or the saved request changed. Copy your note, then reopen the handoff and check Missions.';
        return;
      }
      if (response.status===400) {
        status.textContent='Check the selected timing and your note, then try again.';
        return;
      }
      if (!response.ok) throw new Error();
      const {id}=await response.json();
      if (typeof id!=='string' || !/^[a-f0-9-]{36}$/u.test(id)) throw new Error();
      leaving=true;
      location.assign('../'+id);
    } catch {
      leaving=false;
      status.textContent='Studio could not confirm the review. Your note is still here. Retry with the same details to avoid a second request.';
    } finally {
      if (!leaving) lock(false);
    }
  });
  window.addEventListener('pageshow',()=>{
    leaving=false;
    lock(false);
    status.textContent='';
  });
  window.addEventListener('beforeunload',event=>{
    if(!leaving && field.value.trim()){
      event.preventDefault();
      event.returnValue=true;
    }
  });
}
