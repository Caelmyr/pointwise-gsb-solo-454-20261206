import {receive,verdict} from './receiver.mjs';
import {sourceOf} from './sender.mjs';
import {clocks} from './tape.mjs';
import {decision,initialStep,liveGearChanges,rationale,stallCount,switchedStep,workOrderMode} from './workorder.mjs';

export const framesPerClock=144, sampleRate=8000, amplitude=900;
export function wav(track){
  const count=track.length*framesPerClock, buffer=new ArrayBuffer(44+count*2);
  const view=new DataView(buffer);
  const text=(at,value)=>[...value].forEach((letter,i)=>view.setUint8(at+i,letter.charCodeAt(0)));
  text(0,'RIFF');view.setUint32(4,36+count*2,true);text(8,'WAVE');text(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,count*2,true);
  track.forEach(({level},clock)=>{
    for(let f=0;f<framesPerClock;f++)view.setInt16(44+2*(clock*framesPerClock+f),level*amplitude,true);
  });
  return new Uint8Array(buffer);
}
const labelOf=state=>state.serial?state.serial:state.name;
export function ledger(state){
  const track=receive(state.events);
  const rows=state.events.map((event,index)=>{
    const data=event.kind==='bit'?[event.bit,track[event.clock].step,track[event.clock].level,event.target]:
      event.kind==='step'?['',event.step,'','']:['','','',event.observed];
    return [labelOf(state),index+1,event.kind,event.clock,...data].join(',');
  });
  return ['sleeve,action,kind,clock,bit,step,level,observed-original'].concat(rows).join('\n')+'\n';
}
export function inspectWav(state,input){
  if(!state.clock)return 'Awaiting the first transmitted bit.';
  const expected=wav(receive(state.events));
  return input.length===expected.length&&expected.every((byte,i)=>input[i]===byte)?'Actual WAV frames match the transmitted shift.':'WAV frames differ from the transmitted shift.';
}
export function inspectLedger(state,input){
  if(!state.clock)return 'Awaiting the first transmitted bit.';
  return ledger(state)===input.replaceAll('\r\n','\n')?'Original bit, step and look-ahead actions match.':'Original shift or exact action order differs.';
}
// Original-position ticket: the sealed work-order delivery note. It records only
// what the bench actually did and measured; offline sleeve names stay sealed
// inside the envelope and are never written into the operator ticket.
export function workOrderTicket(state){
  if(!state.serial)throw new RangeError('An original-position ticket is issued for a sealed work-order shift.');
  const source=sourceOf(state);
  const track=receive(state.events);
  const readings=source.samples.slice(0,state.clock);
  const summary={quiet:null,ramp:null,bias:null,tail:null,...measureOnly(track,source.samples)};
  const result=verdict(summary);
  const choice=decision(state);
  return {
    version:'delta-tape/work-order-ticket/1',
    mode:workOrderMode,
    sleeve:state.serial,
    issuedAt:new Date().toISOString(),
    policy:{initialStep,switchedStep,lookClock:8,needleToSwitchClock:{0:8,2:9}},
    clocks:clocks,
    transmitted:state.clock,
    complete:state.clock===clocks,
    stalls:stallCount(state),
    liveGearChanges:liveGearChanges(state),
    lookAheadUsed:state.looked,
    needleObserved:choice.observed,
    switchClock:choice.switchClock,
    finalStep:state.step,
    finalLevel:state.level,
    readings,
    metrics:summary,
    limits:{quiet:14,ramp:5,bias:12,tail:4},
    verdict:result.pending?'pending':result.pass?'pass':'reject',
    rationale,
    events:state.events,
  };
}
function measureOnly(track,source){
  const errors=track.map(({clock,level})=>level-source[clock]);
  const maximum=values=>values.length?Math.max(...values.map(Math.abs)):null;
  const three=errors.slice(2).map((error,index)=>error+errors[index]+errors[index+1]);
  return {
    quiet:errors.length>=8?errors.slice(0,8).reduce((sum,error)=>sum+Math.abs(error),0):null,
    ramp:errors.length>=17?maximum(errors.slice(9,17)):null,
    bias:maximum(three),
    tail:errors.length===20?maximum(errors.slice(17,20)):null,
  };
}
export function ticketText(ticket){
  const line=(name,value,limit)=>`${name}: ${value??'Pending'}${limit===undefined?'':` / limit ${limit}`}`;
  return [
    'DELTA TAPE SEALED WORK-ORDER TICKET',
    `sleeve: ${ticket.serial}`,
    `mode: ${ticket.mode}`,
    `clocks transmitted: ${ticket.transmitted}/${ticket.clocks}`,
    `bench stalls (look-ahead work steps): ${ticket.stalls}`,
    `live gear changes: ${ticket.liveGearChanges} (initial step ${ticket.policy.initialStep}, work step ${ticket.policy.switchedStep})`,
    `clock-8 needle observed: ${ticket.needleObserved??'pending'} -> switch clock ${ticket.switchClock??'pending'}`,
    `final received level: ${ticket.finalLevel}`,
    line('quiet absolute sum 0-7',ticket.metrics.quiet,ticket.limits.quiet),
    line('ramp peak 9-16',ticket.metrics.ramp,ticket.limits.ramp),
    line('three-clock signed-sum peak',ticket.metrics.bias,ticket.limits.bias),
    line('tail peak 17-19',ticket.metrics.tail,ticket.limits.tail),
    `verdict: ${ticket.verdict.toUpperCase()}`,
    `rationale: ${rationale}`,
  ].join('\n')+'\n';
}
export function inspectTicket(state,raw){
  let stored;
  try{stored=JSON.parse(raw);}catch{return 'The ticket is not an original Delta Tape work-order JSON.';}
  if(stored?.version!=='delta-tape/work-order-ticket/1')return 'The ticket version is not an original work-order ticket.';
  const expected=workOrderTicket(state);
  const keys=['sleeve','transmitted','complete','stalls','liveGearChanges','lookAheadUsed','needleObserved','switchClock','finalStep','finalLevel','metrics','verdict','events'];
  const same=keys.every(key=>JSON.stringify(stored[key])===JSON.stringify(expected[key]));
  return same?'Work-order ticket matches the transmitted shift.':'Ticket fields differ from the transmitted shift.';
}
