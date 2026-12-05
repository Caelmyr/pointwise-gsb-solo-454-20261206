import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clocks,tape,names} from '../src/tape.mjs';
import {accumulate,quantize,steps} from '../src/modulation.mjs';
import {change,look,mount,send,visible} from '../src/sender.mjs';
import {receive,measure} from '../src/receiver.mjs';
import {amplitude,framesPerClock,inspectLedger,inspectWav,ledger,sampleRate,wav} from '../src/evidence.mjs';
import {restore,save} from '../src/session.mjs';

const A='Sealed sleeve A',B='Sealed sleeve B',cal='Visible calibration';
function pass(name,first=1,at=clocks,second=4,eye=false,to=clocks){
  let state=change(mount(name),first);
  for(let i=0;i<to;i++){
    if(i===8&&eye)state=look(state);
    if(i===at)state=change(state,second);
    state=send(state);
  }
  return state;
}
const stats=state=>measure(receive(state.events),tape(state.name).samples);

test('tape | both sealed sleeves share eight exact source samples',()=>{
  assert.deepEqual(tape(A).samples.slice(0,8),tape(B).samples.slice(0,8));assert.equal(clocks,20);
});
test('tape | the first branch needle differs at one physical position',()=>{
  assert.equal(tape(A).samples[8],0);assert.equal(tape(B).samples[8],2);
});
test('tape | the visible calibration retains the true signed extremes',()=>{
  assert.equal(tape(cal).sealed,false);assert.equal(Math.min(...tape(cal).samples),-24);assert.equal(Math.max(...tape(cal).samples),24);
});
test('tape | callers cannot change a stored source by editing their copy',()=>{
  const x=tape(A);x.samples[8]=100;assert.equal(tape(A).samples[8],0);
});
test('tape | an unknown original refuses registration',()=>{assert.equal(names.length,3);assert.throws(()=>tape('unknown'));});

test('modulation | a tie is transmitted as up',()=>assert.equal(quantize(0,0),1));
test('modulation | negative pulses preserve sign and clamp at the bound',()=>{
  assert.equal(accumulate(0,0,4),-4);assert.equal(accumulate(-23,0,4),-24);
});
test('modulation | the positive rail saturates without a spurious wrap',()=>assert.equal(accumulate(23,1,4),24));
test('modulation | the next bit depends on the real previous staircase',()=>{
  assert.equal(quantize(4,2),0);assert.equal(quantize(-4,2),1);
});
test('modulation | reject invented step sizes and nonbinary symbols',()=>{
  assert.deepEqual(steps,[1,2,4]);assert.throws(()=>accumulate(0,1,3));assert.throws(()=>accumulate(0,2,1));
});

test('sender | a live step change retains the old real reconstruction level',()=>{
  const source=pass(A,1,20,4,false,7),changed=change(source,4);
  assert.equal(source.level,1);assert.equal(changed.level,1);assert.equal(send(changed).level,-3);
});
test('sender | a true look-ahead records an observation without generating an audio sample',()=>{
  const ready=pass(B,1,20,4,false,8),seen=look(ready);
  assert.equal(seen.clock,8);assert.equal(seen.events.at(-1).observed,2);assert.equal(receive(seen.events).length,8);
});
test('sender | the aperture is closed until the eighth source clock',()=>{
  assert.throws(()=>look(mount(A)));assert.throws(()=>look(pass(A,1,20,4,false,9)));
});
test('sender | a sealed instrument does not reveal a future sample on refresh',()=>{
  const state=pass(A,1,20,4,false,8);assert.deepEqual(visible(state).slice(8),Array(12).fill(null));
  assert.equal(visible(look(state))[8],0);assert.equal(visible(look(state))[9],null);
});
test('sender | only one active step change is permitted after the tape begins',()=>{
  const state=change(send(mount(A)),2);assert.throws(()=>change(state,4));assert.equal(state.events.length,2);
});

test('receiver | the same complete bit sequence can have signed samples of different amplitude',()=>{
  const bits=()=>[...Array(9)].map((_,i)=>({kind:'bit',clock:i,bit:i%2===0?1:0}));
  const first=receive(bits()),second=receive([{kind:'step',clock:0,step:2},...bits()]);
  assert.deepEqual(first.map(x=>x.bit),second.map(x=>x.bit));assert.notDeepEqual(first.map(x=>x.level),second.map(x=>x.level));
});
test('receiver | decoding changes the live step exactly at the recorded clock',()=>{
  const track=receive(pass(B,1,9,4,true).events);assert.equal(track[8].step,1);assert.equal(track[9].step,4);assert.equal(track[9].level,5);
});
test('receiver | shared-prefix paths require different changes after a true look',()=>{
  const a=stats(pass(A,1,8,4,true)),b=stats(pass(B,1,9,4,true));
  assert.deepEqual(a,{quiet:8,ramp:4,bias:11,tail:4});assert.deepEqual(b,{quiet:8,ramp:4,bias:8,tail:3});
});
test('receiver | all consecutive three-clock windows contribute even across a step change',()=>{
  assert.deepEqual(stats(pass(B,1,8,4)),{quiet:8,ramp:9,bias:19,tail:4});
});
test('receiver | missing times stay pending and forged clock jumps are rejected',()=>{
  assert.deepEqual(stats(send(mount(A))),{quiet:null,ramp:null,bias:null,tail:null});
  assert.throws(()=>receive([{kind:'bit',clock:1,bit:1}]));
});

test('evidence | real negative PCM remains exact little-endian signed frames',()=>{
  const wave=wav([{level:-4},{level:1}]);const view=new DataView(wave.buffer);
  assert.equal(view.getInt16(44,true),-4*amplitude);assert.equal(view.getInt16(44+2*framesPerClock,true),amplitude);
});
test('evidence | WAV length follows actual clocks and records the declared rate',()=>{
  const state=pass(B,1,20,4,false,2),out=wav(receive(state.events));
  assert.equal(out.length,44+4*framesPerClock);assert.equal(new DataView(out.buffer).getUint32(24,true),sampleRate);
});
test('evidence | full original waveform and exact action ledger verify independently',()=>{
  const state=pass(B,2,9,4);assert.match(inspectWav(state,wav(receive(state.events))),/match/);assert.match(inspectLedger(state,ledger(state)),/match/);
});
test('evidence | a correct waveform cannot validate a wrong sleeve ledger',()=>{
  const a=pass(A,1,20,4,false,8),b=pass(B,1,20,4,false,8);
  assert.deepEqual(wav(receive(a.events)),wav(receive(b.events)));assert.match(inspectLedger(b,ledger(a)),/differs/);
});
test('evidence | a mere change record cannot be used as original audio',()=>{
  const state=change(mount(A),2);assert.match(inspectWav(state,wav([])),/Awaiting/);assert.match(inspectLedger(state,ledger(state)),/Awaiting/);
});

test('session | reopening before the first new step restores the real level and clock',()=>{
  const a=pass(B,1,20,4,true,9);assert.deepEqual(restore(save(a),mount(B)),a);
  assert.equal(send(change(restore(save(a),mount(B)),4)).level,5);
});
test('session | reopening a look without a send retains the branch and next clock',()=>{
  const a=look(pass(A,1,20,4,false,8));const back=restore(save(a),mount(A));assert.equal(back.clock,8);assert.equal(visible(back)[8],0);assert.throws(()=>look(back));
});
test('session | a forged look-ahead value cannot be replayed',()=>{
  const saved=JSON.parse(save(look(pass(B,1,20,4,false,8))));saved.events.at(-1).observed=0;
  assert.throws(()=>restore(JSON.stringify(saved),mount(B)),/differs/);
});
test('session | an inserted duplicate bit cannot stand in for the next clock',()=>{
  const saved=JSON.parse(save(send(mount(A))));saved.events.push(saved.events[0]);assert.throws(()=>restore(JSON.stringify(saved),mount(A)),/differs/);
});
test('session | saved live bits keep the original staircase after reopen',()=>{
  const original=pass(A,1,8,4,true);assert.deepEqual(receive(restore(save(original),mount(A)).events),receive(original.events));
});
