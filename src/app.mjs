import {clocks,names,tape} from './tape.mjs';
import {change,look,mount,send,visible} from './sender.mjs';
import {receive,measure} from './receiver.mjs';
import {inspectWav,inspectLedger,ledger,wav} from './evidence.mjs';
import {restore,save} from './session.mjs';
const get=id=>document.getElementById(id);
const write=(id,value)=>{get(id).textContent=value;};
get('tape').replaceChildren(...names.map(name=>new Option(name,name)));
let state=mount(get('tape').value),audio;
function slot(value,clock){
  const item=document.createElement('div');item.className='slot'+(value===null?' empty':'');item.dataset.clock=clock;
  const at=document.createElement('time');at.textContent=clock;item.append(at,document.createTextNode(value??'·'));return item;
}
function render(){
  const source=tape(state.name),track=receive(state.events),readings=visible(state),summary=measure(track,source.samples);
  get('source').replaceChildren(...readings.map(slot));
  get('receiver').replaceChildren(...Array.from({length:clocks},(_,i)=>slot(track[i]?.level??null,i)));
  write('clock',`${state.clock} of ${clocks} transmitted · active step ${state.step}`);
  const glance=state.events.find(event=>event.kind==='look');
  write('peek',glance?`Look-ahead at clock 8 · ${glance.observed} · one extra bench cycle`:'');
  get('look').disabled=!source.sealed||state.looked||state.clock!==8;
  get('send').disabled=state.clock>=clocks;get('change').disabled=state.switched||state.clock>=clocks;
  get('play').disabled=get('wav').disabled=!state.clock;
  const names={quiet:'Quiet absolute sum',ramp:'Ramp peak',bias:'Three-clock peak',tail:'Tail peak'};
  get('measure').replaceChildren(...Object.entries(summary).flatMap(([name,value])=>{
    const label=document.createElement('dt'),number=document.createElement('dd');label.textContent=names[name];number.textContent=value??'Pending';number.dataset.measure=name;return [label,number];
  }));
  get('log').replaceChildren(...state.events.map(event=>{
    const line=document.createElement('li');
    const detail=event.kind==='bit'?`bit ${event.bit} · received ${track[event.clock].level}`:event.kind==='step'?`set step ${event.step}`:`look-ahead ${event.observed}`;
    line.textContent=`Clock ${event.clock} · ${detail}`;return line;
  }));
}
function clearPlayer(){if(audio){get('audio').pause();get('audio').removeAttribute('src');get('audio').load();URL.revokeObjectURL(audio);audio=null;}}
function action(op,caption){try{state=op();clearPlayer();render();write('audit',caption);}catch(error){write('audit',error.message);}}
get('mount').addEventListener('click',()=>{get('step').value='1';action(()=>mount(get('tape').value),'Original tape mounted.');});
get('change').addEventListener('click',()=>action(()=>change(state,Number(get('step').value)),'Active step set.'));
get('send').addEventListener('click',()=>action(()=>send(state),'One source bit transmitted.'));
get('look').addEventListener('click',()=>action(()=>look(state),'Read ahead without sending a bit.'));
const waveBlob=()=>new Blob([wav(receive(state.events))],{type:'audio/wav'});
get('play').addEventListener('click',()=>{
  clearPlayer();audio=URL.createObjectURL(waveBlob());const player=get('audio');player.src=audio;
  player.play().catch(error=>write('audit',error.message));
});
function download(name,blob){const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),2000);}
get('wav').addEventListener('click',()=>download('delta-tape-reconstructed.wav',waveBlob()));
get('csv').addEventListener('click',()=>download('delta-tape-bits.csv',new Blob([ledger(state)],{type:'text/csv'})));
get('save').addEventListener('click',()=>download('delta-tape-shift.json',new Blob([save(state)],{type:'application/json'})));
function file(id,op){get(id).addEventListener('change',async event=>{
  const source=event.target.files[0];event.target.value='';if(!source)return;
  try{await op(source);}catch(error){write('audit',error.message);}
});}
file('open',async source=>{
  const old=restore(await source.text());action(()=>old,'Original shift reopened.');get('step').value=String(state.step);get('tape').value=state.name;
});
file('check-wav',async source=>write('audit',inspectWav(state,new Uint8Array(await source.arrayBuffer()))));
file('check-csv',async source=>write('audit',inspectLedger(state,await source.text())));
render();
