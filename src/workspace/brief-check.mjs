import {approvalWording} from './claims.mjs';

export const protectedInput=part=>Boolean(part.fixed||part.sheet&&part.direction);

// Reading cues, not verdicts. Trigger on a new subject area rather than a
// literal diff, so rephrasing an input that's in the brief stays quiet.
const concerns=[
  ['player input',/\b(?:press(?:ing|es|ed)?|button|keybind|joystick|gamepad|tap(?:s|ping)?|click(?:s|ing)?|(?:player |successful |accepted |missed )?inputs?|missed attempt)\b/iu],
  ['schedule',/\b(?:deadlines?|due date|estimates?|(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)[ -]?(?:hours?|days?|weeks?|months?))\b/iu],
  ['timing',/\b(?:frames?\s*#?\d+|\d+(?:[.,]\d+)?\s*(?:frames?|fps|ms|seconds?|milliseconds?)|\d{1,2}:\d{2}(?::\d{2}){0,2})\b/iu],
  ['spending',/\b(?:budget|purchase|spend(?:ing)?|payment|pay(?:ing)?|dollars?|euros?)\b|[$£€]\s?\d/iu]
];
export function checkTopics(part,brief){
  if(protectedInput(part)||part.sheet)return [];
  const topics=concerns.filter(([,pattern])=>pattern.test(part.value)&&!pattern.test(brief)).map(([topic])=>topic);
  if(approvalWording(part.value))topics.push('approval');
  return topics;
}
