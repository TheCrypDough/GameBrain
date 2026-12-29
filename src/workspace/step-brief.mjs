// The common brief stays unchanged. Only the current step receives this
// direction. A later answer may of course reflect or quote it.
export const directionLimit=220;
export function stepBrief(brief,direction){
  return direction?brief+'\nFor this step · '+direction:brief;
}

export function directionData(directions){
  return directions.some(value=>value.trim())?{directions:directions.map(v=>v.trim())}:{};
}
