// One read of the native client's plan windows. Never retain or display
// account labels, organization names, credit balances or raw diagnostics.
export function supportsLimits(kind,version) {
  if (kind==='codex') return true;
  if (kind!=='antigravity' || !/^\d+\.\d+\.\d+$/u.test(version??'')) return false;
  const [major,minor,patch]=version.split('.').map(Number);
  return major>1 || major===1 && (minor>5 || minor===5 && patch>=22);
}

function window(minutes,left,reset,now) {
  if (!Number.isInteger(minutes) || minutes<1 || minutes>60*24*366 ||
      !Number.isFinite(left) || left<0 || left>100) return;
  // A timestamp in the past (including the CLI's epoch sentinel) does
  // not tell a creator when more usage will actually become available.
  const resetsAt=Number.isFinite(reset) && reset>now && reset<=now+366*86400000 ? reset : null;
  return {minutes,left,resetsAt};
}

function codexPool(reply) {
  // The compatibility field can refer to a different limit. Prefer the
  // Codex pool explicitly and omit unrelated model and organization data.
  const pool=reply?.rateLimitsByLimitId?.codex ?? reply?.rateLimits;
  return pool && (pool.limitId==null || pool.limitId==='codex') ? pool : null;
}

export function codexLimitReached(reply) {
  const state=codexPool(reply)?.rateLimitReachedType;
  return typeof state==='string' && state.trim().length>0;
}

export function codexWindows(reply,now) {
  const pool=codexPool(reply);
  if (!pool || pool.rateLimitReachedType) return [];
  return [pool.primary,pool.secondary].flatMap(entry=>{
    if (!Number.isFinite(entry?.usedPercent)) return [];
    const item=window(entry.windowDurationMins,100-entry.usedPercent,
      Number.isSafeInteger(entry.resetsAt)?entry.resetsAt*1000:null,now);
    return item?[item]:[];
  });
}

export function geminiWindows(reply,now) {
  const groups=reply?.command?.data?.groups;
  if (reply?.status!=='SUCCESS' || reply.command?.name!=='usage' || !Array.isArray(groups) ||
      (reply.num_turns!=null && reply.num_turns!==0) || reply.error) return [];
  const accepted=new Map();
  for (const group of groups) {
    if (!Array.isArray(group?.buckets)) continue;
    for (const item of group.buckets) {
      const period=item?.id==='gemini-5h'?'5h':item?.id==='gemini-weekly'?'weekly':null;
      if (!period) continue;
      const minutes=period==='5h'?300:10080;
      if (accepted.has(minutes) || (item.window!=null && item.window!==period)) return [];
      const reset=typeof item.reset_time==='string'?Date.parse(item.reset_time):null;
      const row=Number.isFinite(item.remaining_fraction) &&
        window(minutes,item.remaining_fraction*100,reset,now);
      if (row) accepted.set(minutes,row);
    }
  }
  return [...accepted.values()].sort((a,b)=>a.minutes-b.minutes);
}
