export function createLocalWorker({ jobs, perform, clock = Date.now }) {
  let active;

  function start(job) {
    if (active || job.status !== 'queued') return;
    const claim = jobs.claim(job.id, clock());
    if (!claim) return;
    const heartbeat = setInterval(() => {
      try { jobs.renew(claim.id, claim.token, clock()); } catch (error) { console.error('GameBrain local worker lease:', error.message); }
    }, 20_000);
    heartbeat.unref();
    active = Promise.resolve().then(() => perform(claim))
      .catch(error => ({ status: 'failed', answer: (String(error.stderr ?? '').trim() || String(error.message)).slice(0, 4000) }))
      .then(result => jobs.finish(claim.id, claim.token, result, clock()))
      .catch(error => console.error('GameBrain local worker result:', error.message))
      .finally(() => { clearInterval(heartbeat); active = undefined; });
  }

  return {
    queue({ requestId, taskId, workspace, action, input }) {
      if (typeof requestId !== 'string' || !/^[a-f0-9]{64}$/u.test(requestId) || !workspace || !taskId || !action) {
        throw new Error('The local worker requires an approved task and a delivery key.');
      }
      const job = jobs.enqueue({ id: requestId, taskId, workspace, action, input }, clock());
      start(job);
      return { deliveryId: job.id, status: job.status };
    },
    delivery(id) {
      const job = jobs.status(id, clock());
      if (!job) throw new Error('The local delivery was not found.');
      start(job);
      return { id, status: job.status, answer: job.answer };
    },
    async stop() { await active; }
  };
}
