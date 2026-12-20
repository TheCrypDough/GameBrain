import { hostClients, withHost, fingerprint, isSubscription, ProviderError, messages, providers, verify } from './host.mjs';
import { discover, readLimits, submit } from './clients.mjs';
import { supportsLimits } from './limits.mjs';
import { skillPlanningWork } from '../role-skills.mjs';
import { studioLead } from '../lead-review.mjs';
import { specialistConsultant } from '../specialist-roster.mjs';

// The browser sees only a catalogue. Neither a browser request nor a project
// file can supply an executable, a credential, an endpoint or a launch flag.
export function subscriptionRegistry(clients=hostClients(), host=withHost) {
  const enabled = new Map(clients.map(c=>[c.kind,c]));
  const status = new Map();
  const routes = new Map();
  const loading = new Map();
  const reading = new Map();
  const active = new Set();

  function report(kind,state,items=[]) {
    for (const [id,route] of routes) if (route.provider===kind) routes.delete(id);
    for (const route of items) routes.set(route.id,route);
    status.set(kind,state);
  }

  function options() {
    return [...routes.values()].map(({id,provider,model,digest})=>({id,provider,model,digest}));
  }

  async function read(kind) {
    verify(enabled.has(kind),'missing');
    const client = enabled.get(kind);
    const info = await host(client, io=>discover(kind,io));
    return info.models.map(model=>makeRoute(client,info,model));
  }

  function makeRoute(client,{version,stamp},model) {
    const provider = client.kind;
    const digest = fingerprint([provider,model,stamp]);
    const id = 'sub-'+digest.slice(0,24);
    // A result belongs to this account, binary revision and model. Reopening
    // a browser, refreshing the list or changing a future assignment cannot
    // repoint work that was already in the queue.
    async function use(work) {
      verify(!active.has(provider) && !loading.has(provider),'busy');
      verify(routes.get(id)?.digest===digest,'changed');
      active.add(provider);
      try {
        return await host(client,work);
      } catch (error) {
        if (error instanceof ProviderError && ['missing','account','changed','login','models'].includes(error.code))
          report(provider,{code:error.code});
        throw error;
      } finally {
        active.delete(provider);
      }
    }
    const route = {id,provider,model,digest,version,
      async installedDigest() {
        verify(routes.get(id)?.digest===digest,'changed');
        return digest;
      },
      async limits() {
        verify(supportsLimits(provider,version),'limits');
        verify(!reading.has(provider),'busy');
        const done=Promise.withResolvers();
        reading.set(provider,done.promise);
        try {
          return await use(io=>readLimits(provider,io,stamp,version));
        } finally {
          reading.delete(provider);
          done.resolve();
        }
      },
      async complete(request) {
        verify(request.digest===digest,'changed');
        // A creator checking an account must not fail an approved task.
        // Wait only for metadata, then check the original choice again.
        const pending=reading.get(provider) ?? loading.get(provider);
        if (pending) await pending;
        return use(async io=>{
          const latest = await discover(provider,io);
          verify(latest.stamp===stamp && latest.models.includes(model),'changed');
          return submit(provider,io,model,request,latest.identity);
        });
      }
    };
    return Object.freeze(route);
  }

  function refreshOne(kind) {
    if (!enabled.has(kind)) throw new ProviderError('missing');
    if (loading.has(kind)) return loading.get(kind);
    if (active.has(kind)) throw new ProviderError('busy');
    const promise = (async()=>{
      let items = [],state;
      try {
        items = await read(kind);
        state={code:'ready',version:items[0].version};
      } catch (error) {
        state={code:error instanceof ProviderError && Object.hasOwn(messages,error.code) ? error.code : 'failed'};
        if (error instanceof ProviderError && error.installedVersion) state.version=error.installedVersion;
      }
      report(kind,state,items);
    })().finally(()=>loading.delete(kind));
    loading.set(kind,promise);
    return promise;
  }

  return {
    get enabled() { return enabled.size>0; },
    options,
    status() {
      return Object.entries(providers).map(([kind,info])=>({
        kind,...info,...(status.get(kind)??{code:enabled.has(kind)?'unchecked':'off'}),
        ...(enabled.get(kind)?.wsl && {inWsl:true}),
        models:options().filter(o=>o.provider===kind)
      }));
    },
    async refresh(kind) {
      if (kind) await refreshOne(kind);
      else for (const id of enabled.keys()) await refreshOne(id);
    },
    get(id) { return routes.get(id); },
    async limits(kind,id) {
      const route=routes.get(id);
      verify(route && route.provider===kind,'changed');
      return route.limits();
    },
    async verifyChoice(id) {
      const picked = routes.get(id);
      verify(picked,'changed');
      await refreshOne(picked.provider);
      const current = routes.get(id);
      verify(current?.digest===picked.digest,'changed');
      return {id,provider:current.provider,model:current.model,digest:current.digest};
    }
  };
}

// A signed-in client can compare the approved discussion or take a
// named text assignment in a separately authorized draft. Never route
// legacy Canvas work, revision evidence or media via these permissions.
const sourceFields = new Set(['kind','postId','missionId','briefId','author','body','roleId','previousQuestion','excerpt','crewProposal']);
export function canvasTextSource(source) {
  return ['brief','handoff','direct'].includes(source?.kind) && typeof source.body === 'string' &&
    typeof source.author === 'string' && Object.entries(source).every(([key,value]) =>
      value == null || sourceFields.has(key) && ['boolean','string'].includes(typeof value));
}

function approvedCanvasText(input) {
  const { canvasReplyPlan: plan, leadReview: lead, specialistWork: work, canvasTextUse } = input;
  if (!plan && !input.canvasTeamReview && !canvasTextUse) return true;
  if (canvasTextUse === 'comparison') {
    if (input.agentId !== studioLead.id || input.specialistSkill.id !== 'gamebrain-' + studioLead.guideRoleId ||
        !lead?.assignments?.length || lead.canvasReference || lead.returnEvent || lead.returnLabels || lead.cueDelay) return false;
    // Drafting precedes the team replies. Check them again at dispatch.
    if (!plan) return Boolean(input.canvasTeamReview);
  } else if (canvasTextUse === 'assignment') {
    if (!plan || input.agentId !== specialistConsultant.id || !work?.roleId ||
        input.specialistSkill.id !== 'gamebrain-' + work.roleId ||
        Object.keys(work).some(key => !['roleId','brief','project','gameDesign'].includes(key))) return false;
  } else return false;
  if (!canvasTextSource(plan.source) || typeof plan.focus !== 'string' ||
      Object.keys(plan).some(key => !['source','focus','team'].includes(key))) return false;
  if (!plan.team) return plan.source.kind === 'handoff';
  const { question, replies } = plan.team;
  return typeof question === 'string' && Array.isArray(replies) && replies.length >= 2 &&
    replies.every(reply => typeof reply?.author === 'string' && typeof reply.body === 'string' &&
      typeof reply.excerpt === 'boolean' && !reply.replayEdit);
}

export function assertSubscriptionScope(input, action) {
  if (!isSubscription(input.provider)) return;
  // Do not widen a text assignment to an editor, inspection, build, council,
  // external research, untyped legacy job or arbitrary project task.
  const {consultation,leadReview,specialistWork}=input;
  verify(action==='plan' && input.specialistSkill?.id &&
    [consultation,leadReview,specialistWork].filter(Boolean).length===1 &&
    (!consultation || consultation.roleId && !consultation.opinion && !consultation.panelId) &&
    (!specialistWork || skillPlanningWork(specialistWork)) &&
    (!leadReview || !leadReview.experiment && !leadReview.playable && !leadReview.audiencePlan) &&
    !input.qaPlanning && !input.artInspection && !input.editInspection && !input.council &&
    !input.sourceCoordination && !input.productionDebrief && approvedCanvasText(input),'scope');
}
