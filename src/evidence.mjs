import {receive} from './receiver.mjs';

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
export function ledger(state){
  const track=receive(state.events);
  const rows=state.events.map((event,index)=>{
    const data=event.kind==='bit'?[event.bit,track[event.clock].step,track[event.clock].level,'']:
      event.kind==='step'?['',event.step,'','']:['','','',event.observed];
    return [state.name,index+1,event.kind,event.clock,...data].join(',');
  });
  return ['tape,action,kind,clock,bit,step,level,lookahead',...rows].join('\n')+'\n';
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
