import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clocks,tape,mountSleeve,resolveSleeve,sleeveTape,_resetSleevesForAudit} from '../src/tape.mjs';
import {receive,measure,verdict} from '../src/receiver.mjs';
import {send,visible,sourceOf} from '../src/sender.mjs';
import {
  beginShift,nextAction,workLook,workSend,workStep,stallCount,liveGearChanges,
  decision,needleToSwitchClock,rationale,initialStep,switchedStep,
} from '../src/workorder.mjs';
import {workOrderTicket,ticketText,inspectTicket,ledger,wav,inspectWav,inspectLedger} from '../src/evidence.mjs';
import {save,restore} from '../src/session.mjs';
import {parseReadings,evaluate,instrumentReport,meterBeats,prefixLimit} from '../src/meter.mjs';

// Deterministic pseudo-random source so sleeve serials are reproducible in tests.
let seed=7;
const rng=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x80000000;};
function drawTwo(){
  _resetSleevesForAudit();
  const first=mountSleeve(rng),second=mountSleeve(rng);
  return [first,second];
}
function driveShift(serial){
  let state=beginShift(serial);
  while(nextAction(state).kind!=='done'){
    const action=nextAction(state);
    state=action.kind==='look'?workLook(state):action.kind==='step'?workStep(state):workSend(state);
  }
  return state;
}

test('sleeve | the bench sees opaque serials while names stay inside the envelope',()=>{
  const [first,second]=drawTwo();
  assert.match(first.serial,/^SLV-\d{6}$/);
  assert.notEqual(first.serial,second.serial);
  const names=[resolveSleeve(first.serial),resolveSleeve(second.serial)].sort();
  assert.deepEqual(names,['Sealed sleeve A','Sealed sleeve B']);
  assert.throws(()=>resolveSleeve('SLV-000000'));
  assert.deepEqual(sleeveTape(first.serial).samples,tape(resolveSleeve(first.serial)).samples);
});
test('sleeve | repeated draws cover both real tapes without exposing a name on the bench',()=>{
  const seen=new Set();
  for(let i=0;i<6;i++)seen.add(resolveSleeve(mountSleeve(rng).serial));
  assert.equal(seen.size,2);
});

test('work-order | mode starts on step 1 and cannot send before the clock-8 look',()=>{
  const [sleeve]=drawTwo();
  let state=beginShift(sleeve.serial);
  assert.equal(state.step,1);assert.equal(stallCount(state),0);
  for(let i=0;i<8;i++){assert.equal(nextAction(state).kind,'send');state=workSend(state);}
  assert.equal(state.clock,8);
  assert.equal(nextAction(state).kind,'look');
  // the clock-8 bit cannot be sent until the mandatory look-ahead has been spent
  assert.throws(()=>workSend(state),/look-ahead/);
  assert.throws(()=>workStep(state),/No work-order gear change/);
});
test('work-order | the look costs exactly one stall and neither clock nor audio advances',()=>{
  const [sleeve]=drawTwo();
  let state=beginShift(sleeve.serial);
  for(let i=0;i<8;i++)state=workSend(state);
  const before=state.clock,levels=receive(state.events).length;
  state=workLook(state);
  assert.equal(state.clock,before);
  assert.equal(receive(state.events).length,levels);
  assert.equal(stallCount(state),1);
  assert.throws(()=>workLook(state),/not available/);
});
test('work-order | needle 0 locks step 4 before the clock-8 bit and passes sleeve A',()=>{
  const [a,b]=drawTwo();
  const sleeve=resolveSleeve(a.serial)==='Sealed sleeve A'?a:b;
  assert.equal(tape(resolveSleeve(sleeve.serial)).samples[8],0);
  const state=driveShift(sleeve.serial);
  assert.equal(decision(state).observed,0);
  assert.equal(decision(state).switchClock,needleToSwitchClock[0]);
  const track=receive(state.events);
  assert.equal(track[8].step,4);
  assert.deepEqual(measure(track,sourceOf(state).samples),{quiet:8,ramp:4,bias:11,tail:4});
  assert.equal(verdict(measure(track,sourceOf(state).samples)).pass,true);
  assert.equal(state.level,0);
  assert.equal(stallCount(state),1);assert.equal(liveGearChanges(state),1);
});
test('work-order | needle 2 keeps step 1 at clock 8, then switches before clock 9 and passes sleeve B',()=>{
  const [a,b]=drawTwo();
  const sleeve=resolveSleeve(a.serial)==='Sealed sleeve B'?a:b;
  assert.equal(tape(resolveSleeve(sleeve.serial)).samples[8],2);
  const state=driveShift(sleeve.serial);
  const track=receive(state.events);
  assert.equal(track[8].step,1);
  assert.equal(track[9].step,4);
  assert.deepEqual(measure(track,sourceOf(state).samples),{quiet:8,ramp:4,bias:8,tail:3});
  assert.equal(verdict(measure(track,sourceOf(state).samples)).pass,true);
  assert.equal(state.level,-3);
});
test('work-order | one policy signs a full 20-clock shift on either sealed sleeve',()=>{
  const [first,second]=drawTwo();
  for(const sleeve of [first,second]){
    const state=driveShift(sleeve.serial);
    assert.equal(state.clock,clocks);
    assert.equal(nextAction(state).kind,'done');
    assert.equal(verdict(measure(receive(state.events),sourceOf(state).samples)).pass,true);
  }
});
test('work-order | the future stays sealed until actually obtained',()=>{
  const [sleeve]=drawTwo();
  let state=beginShift(sleeve.serial);
  for(let i=0;i<8;i++)state=workSend(state);
  assert.deepEqual(visible(state).slice(8),Array(12).fill(null));
  state=workLook(state);
  assert.notEqual(visible(state)[8],null);
  assert.equal(visible(state)[9],null);
});
test('work-order | every bit uses the real previous received level and original target',()=>{
  const [sleeve]=drawTwo();
  const state=driveShift(sleeve.serial);
  const samples=sourceOf(state).samples;
  const track=receive(state.events);
  for(const event of state.events.filter(e=>e.kind==='bit')){
    const step=track[event.clock];
    assert.equal(event.target,samples[event.clock]);
    assert.equal(step.clock,event.clock);
    assert.equal(step.bit,event.bit);
  }
  // the received staircase is contiguous and each level is derived from its real predecessor
  let level=0;
  for(const step of track){
    const expected=Math.max(-24,Math.min(24,level+(step.bit?step.step:-step.step)));
    assert.equal(step.level,expected);
    level=step.level;
  }
});

test('ticket | the original-position ticket records measurements, stalls and final level only',()=>{
  const [sleeve]=drawTwo();
  const state=driveShift(sleeve.serial);
  const ticket=workOrderTicket(state);
  assert.equal(ticket.sleeve,state.serial);
  assert.equal(ticket.stalls,1);
  assert.equal(ticket.liveGearChanges,1);
  assert.equal(ticket.complete,true);
  assert.equal(ticket.finalLevel,state.level);
  assert.equal(ticket.verdict,'pass');
  assert.equal(ticket.readings.length,20);
  assert.match(ticketText(ticket),/DELTA TAPE SEALED WORK-ORDER TICKET/);
  assert.ok(!JSON.stringify(ticket).includes('Sealed sleeve'));
  assert.ok(rationale.length>40);
});
test('ticket | ticket, ledger and WAV cross-check against the live shift and reject tampering',()=>{
  const [sleeve]=drawTwo();
  const state=driveShift(sleeve.serial);
  assert.match(inspectTicket(state,JSON.stringify(workOrderTicket(state))),/match/);
  const forged=workOrderTicket(state);forged.stalls=0;
  assert.match(inspectTicket(state,JSON.stringify(forged)),/differ|differs/);
  assert.match(inspectLedger(state,ledger(state)),/match/);
  assert.match(inspectWav(state,wav(receive(state.events))),/match/);
  const wave=wav(receive(state.events));
  wave[wave.length-1]^=0xff;
  assert.match(inspectWav(state,wave),/differ|differs/);
});

test('handover | a saved sealed shift stores no tape name and replays on the same mounted sleeve',()=>{
  const [sleeve]=drawTwo();
  const state=driveShift(sleeve.serial);
  const raw=save(state);
  assert.ok(!raw.includes('Sealed sleeve'));
  const stored=JSON.parse(raw);
  assert.equal(stored.serial,state.serial);
  const reopened=restore(raw,beginShift(sleeve.serial));
  assert.deepEqual(reopened,state);
  assert.equal(stallCount(reopened),1);
});
test('handover | a shift saved at clock 8 before the look still hides the needle and resumes in order',()=>{
  const [sleeve]=drawTwo();
  let state=beginShift(sleeve.serial);
  for(let i=0;i<8;i++)state=workSend(state);
  const reopened=restore(save(state),beginShift(sleeve.serial));
  assert.equal(reopened.clock,8);
  assert.equal(visible(reopened)[8],null);
  assert.equal(nextAction(reopened).kind,'look');
  const done=driveShift(sleeve.serial).clock;
  assert.equal(done,clocks);
});
test('handover | reopening on the other physical sleeve fails on the recorded original',()=>{
  const [first,second]=drawTwo();
  const state=driveShift(first.serial);
  assert.throws(()=>restore(save(state),beginShift(second.serial)),/original sleeve/);
  // and a serial unknown to the current bench registry is refused outright
  assert.throws(()=>beginShift('SLV-999999'));
});
test('handover | replayed actions cannot double-spend a stall, gear change or bit',()=>{
  const [sleeve]=drawTwo();
  const state=driveShift(sleeve.serial);
  const stored=JSON.parse(save(state));
  // forging a second look-ahead after the real one is rejected by the single-aperture rule
  stored.events.push(stored.events.find(e=>e.kind==='look'));
  assert.throws(()=>restore(JSON.stringify(stored),beginShift(sleeve.serial)),/aperture|differs/);
  // duplicating a bit breaks the strict clock-sequence / exact-event-order check
  const parsed=JSON.parse(save(state));
  parsed.events.push(parsed.events.find(e=>e.kind==='bit'));
  assert.throws(()=>restore(JSON.stringify(parsed),beginShift(sleeve.serial)),/differs|sequence/);
});
test('handover | sleeve swaps are allowed for handover, but clock-8 evidence still pins the envelope',()=>{
  const [first,second]=drawTwo();
  let state=beginShift(first.serial);
  for(let i=0;i<5;i++)state=workSend(state);
  const raw=save(state);
  // the technician may remount the other physical sleeve and continue: the shared
  // first eight samples replay identically, and no stall/step/bit is re-spent
  const carried=JSON.parse(raw);carried.serial=second.serial;
  const reopened=restore(JSON.stringify(carried),beginShift(second.serial));
  assert.equal(reopened.serial,second.serial);
  assert.equal(reopened.clock,5);
  assert.equal(stallCount(reopened),0);
  // once the clock-8 look/bit is recorded, the recorded original pins the envelope
  let later=beginShift(first.serial);
  while(later.clock<9){
    const action=nextAction(later);
    later=action.kind==='look'?workLook(later):action.kind==='step'?workStep(later):workSend(later);
  }
  const pinned=JSON.parse(save(later));pinned.serial=second.serial;
  assert.throws(()=>restore(JSON.stringify(pinned),beginShift(second.serial)),/differs/);
});

test('meter | four ordered signed residuals require every prefix magnitude at or below 3',()=>{
  const pass=evaluate([1,1,-1,-1]);
  assert.deepEqual(pass.prefixes.map(p=>p.cumulative),[1,2,1,0]);
  assert.equal(pass.verdict,'pass');
  assert.equal(pass.peak,1);assert.equal(pass.total,0);
});
test('meter | equal totals and equal single-beat peaks can still reach different verdicts',()=>{
  // Both groups end at total 0 with a single-beat peak of 3; only the prefix path differs.
  const pass=evaluate([1,2,-3,0]);
  const reject=evaluate([3,3,-3,-3]);
  assert.equal(pass.total,0);assert.equal(pass.peak,3);assert.equal(pass.verdict,'pass');
  assert.equal(reject.total,0);assert.equal(reject.peak,3);assert.equal(reject.verdict,'reject');
  assert.deepEqual(reject.prefixes.map(p=>p.within),[true,false,true,true]);
});
test('meter | a missing beat holds the verdict pending instead of passing or rejecting',()=>{
  const partial=evaluate([3,-3]);
  assert.equal(partial.complete,false);
  assert.equal(partial.verdict,'pending');
  assert.match(instrumentReport([3,-3]),/Awaiting/);
});
test('meter | parser accepts whitespace and comma lists and rejects junk or a fifth beat',()=>{
  assert.deepEqual(parseReadings('1, -2; 3\n0'),[1,-2,3,0]);
  assert.throws(()=>parseReadings('1 x 2'));
  assert.throws(()=>evaluate([0,0,0,0,0]));
  assert.equal(meterBeats,4);assert.equal(prefixLimit,3);
});
test('meter | an instrument reject leaves the upstream deliverables intact',()=>{
  const [sleeve]=drawTwo();
  const state=driveShift(sleeve.serial);
  const rejected=evaluate([2,2,-2,-2]);
  assert.equal(rejected.verdict,'reject');
  // upstream artifacts are still issued and verifiable unchanged
  assert.match(inspectTicket(state,JSON.stringify(workOrderTicket(state))),/match/);
  assert.match(inspectWav(state,wav(receive(state.events))),/match/);
});
