import {clocks} from './tape.mjs';
import {change,look,mountSealed,send,sourceOf} from './sender.mjs';

// Sealed work-order policy, fixed before the first bit is sent.
// The policy knows only the two possible sealed tapes (their shared first eight
// samples and the two possible clock-8 needles); it never asks the envelope for
// a tape name or for a future sample.
export const workOrderMode='sealed-work-order';
export const initialStep=1;
export const switchedStep=4;
export const lookClock=8;
// Observed clock-8 needle -> clock at which the step is locked to 4, before that
// clock's own bit is sent. The same strategy services both sleeves this way.
export const needleToSwitchClock={0:8,2:9};
export const rationale=[
  'Two sealed sleeves share clocks 0-7 and first differ at clock 8 (needles 0 and 2).',
  'The sealed aperture opens once, just before the clock-8 bit, and one look-ahead costs one bench stall.',
  'Needle 0: lock step 4 before sending clock 8, so the steep climb of sleeve A is tracked immediately.',
  'Needle 2: keep step 1 for clock 8 (sleeve B is still near the quiet band), then lock step 4 before clock 9.',
  'At most one live gear change is used; every earlier bit and every received level stays unchanged.',
  'Offline cross-check only: sleeve A measures quiet 8 / ramp 4 / three-clock 11 / tail 4; sleeve B measures 8 / 4 / 8 / 3.',
].join(' ');

export function beginShift(serial){
  const state=mountSealed(serial);
  if(!sourceOf(state).sealed)throw new RangeError('A sealed work-order only accepts a sealed sleeve.');
  return state;
}
export function stallCount(state){
  // Look-ahead is a real bench work step that neither advances the source clock nor emits a sample.
  return state.events.filter(event=>event.kind==='look').length;
}
export function liveGearChanges(state){
  // Step records at clock 0 are pre-start locks and consume no live change.
  return state.events.filter(event=>event.kind==='step'&&event.clock>0).length;
}
export function decision(state){
  const peek=state.events.find(event=>event.kind==='look');
  if(!peek)return {observed:null,switchClock:null};
  const switchClock=needleToSwitchClock[peek.observed];
  if(switchClock===undefined)throw new RangeError('The look-ahead needle matches no registered sealed sleeve.');
  return {observed:peek.observed,switchClock};
}
export function nextAction(state){
  if(state.clock>=clocks)return {kind:'done'};
  if(state.clock===lookClock&&!state.looked)return {kind:'look',reason:'Open the sealed aperture once; this is the single stall.'};
  const {switchClock}=decision(state);
  if(switchClock!==null&&state.clock===switchClock&&!state.switched)
    return {kind:'step',step:switchedStep,reason:'Lock the order step for this clock before sending its original-position bit.'};
  return {kind:'send',reason:'Send one bit from the actual sample and the real previous received level.'};
}
export function workLook(state){
  const action=nextAction(state);
  if(action.kind!=='look')throw new RangeError('The work-order aperture is not available at this clock.');
  return look(state);
}
export function workSend(state){
  const action=nextAction(state);
  if(action.kind==='look')throw new RangeError('The clock-8 look-ahead must be spent before the clock-8 bit.');
  if(action.kind==='step')return send(change(state,action.step));
  if(action.kind==='send')return send(state);
  throw new RangeError('The work-order shift is already complete.');
}
// One order action per bench action button: the clock-8 step lock and its bit
// are separate real actions, preserving the exact order "lock stride, then send".
export function workStep(state){
  const action=nextAction(state);
  if(action.kind!=='step')throw new RangeError('No work-order gear change is due at this clock.');
  return change(state,action.step);
}
