import {clocks,names,tape,mountSleeve} from './tape.mjs';
import {change,look,mount,send,visible,sourceOf} from './sender.mjs';
import {receive,measure,verdict,limits} from './receiver.mjs';
import {
  inspectWav,inspectLedger,ledger,wav,workOrderTicket,ticketText,inspectTicket,
} from './evidence.mjs';
import {restore,save} from './session.mjs';
import {
  beginShift,nextAction,workLook,workSend,workStep,
  stallCount,liveGearChanges,rationale,
} from './workorder.mjs';
import {parseReadings,evaluate,instrumentReport,meterBeats} from './meter.mjs';

const get=id=>document.getElementById(id);
const write=(id,value)=>{get(id).textContent=value;};

let mode='workorder';
let state=null;                 // mounted bench state, or null before mounting
let drawnSleeve=null;           // {serial} drawn from the registry, not yet mounted
let meterValues=[];

// ---- small view helpers -------------------------------------------------
function slot(value,clock){
  const item=document.createElement('div');
  item.className='slot'+(value===null?' empty':'');
  item.dataset.clock=clock;
  const at=document.createElement('time');at.textContent=clock;
  item.append(at,document.createTextNode(value??'·'));
  return item;
}
function setAudit(text){write('audit',text);}
function action(op,caption){
  try{state=op();clearPlayer();render();setAudit(caption);}
  catch(error){setAudit(error.message);}
}
function clearPlayer(){
  const player=get('audio');
  if(player.src){player.pause();player.removeAttribute('src');player.load();URL.revokeObjectURL(player.src);}
}
function download(name,blob){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);link.download=name;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),2000);
}
function fileInput(id,op){
  get(id).addEventListener('change',async event=>{
    const source=event.target.files[0];event.target.value='';
    if(!source)return;
    try{await op(source);}catch(error){setAudit(error.message);}
  });
}

// ---- mode switching -----------------------------------------------------
get('mode').addEventListener('change',event=>{
  if(state&&state.clock>0){
    get('mode').value=mode;
    setAudit('第一位发出后运行方式即锁定，先保存班次或换下当前封套。');
    return;
  }
  mode=event.target.value;
  state=null;drawnSleeve=null;clearPlayer();render();
});

// ---- sealed work-order bench -------------------------------------------
get('draw-sleeve').addEventListener('click',()=>{
  try{
    const sleeve=mountSleeve();
    drawnSleeve=sleeve;
    setAudit(`抽到封套 ${sleeve.serial}（带名封在套内）。装上台面后才可发位。`);
    render();
  }catch(error){setAudit(error.message);}
});
get('mount-sleeve').addEventListener('click',()=>{
  if(!drawnSleeve){setAudit('先从封套堆抽一只封套。');return;}
  try{
    state=beginShift(drawnSleeve.serial);
    setAudit(`封套 ${state.serial} 已装上台面，工单策略生效：步幅 1 起步。`);
    render();
  }catch(error){setAudit(error.message);}
});
get('unmount-sleeve').addEventListener('click',()=>{
  if(state&&state.clock>0)setAudit('已保存班次后可换套；台面状态已留档，停拍、档与位不会重复。');
  state=null;drawnSleeve=null;render();
});
get('work-action').addEventListener('click',()=>{
  if(!state)return;
  const next=nextAction(state);
  if(next.kind==='look')action(()=>workLook(state),'前读窗口打开：占 1 个台面工步（本带唯一停拍），原钟与 WAV 均不推进。');
  else if(next.kind==='step')action(()=>workStep(state),'先锁该拍步幅（一次真实改档），已发各拍与接收级照旧。');
  else if(next.kind==='send')action(()=>workSend(state),'按实得样本与上一真实接收级发出一位，原钟推进。');
});

// ---- manual calibration bench ------------------------------------------
get('tape').replaceChildren(...names.filter(name=>!tape(name).sealed).map(name=>new Option(name,name)));
get('mount').addEventListener('click',()=>action(()=>mount(get('tape').value),'可见校准带已装上。'));
get('change').addEventListener('click',()=>action(()=>change(state,Number(get('step').value)),'步幅已锁。'));
get('send').addEventListener('click',()=>action(()=>send(state),'一位已发。'));
get('look').addEventListener('click',()=>action(()=>look(state),'前读一次，不发位。'));

// ---- rendering ----------------------------------------------------------
function render(){
  const workMode=mode==='workorder';
  get('workorder-panel').hidden=!workMode;
  get('manual-panel').hidden=workMode;

  // sleeve badge and buttons
  get('slot').textContent=state?.serial??drawnSleeve?.serial??'未装封套';
  get('draw-sleeve').disabled=!!state||!!drawnSleeve;
  get('mount-sleeve').disabled=!!state||!drawnSleeve;
  get('unmount-sleeve').disabled=!state;

  if(workMode){
    write('policy','工单策略：步幅 1 起步；钟 8 发位前必须前读一次（1 停拍）；针值 0 → 发钟 8 前锁步幅 4；针值 2 → 钟 8 仍用步幅 1，发钟 9 前锁步幅 4。全程最多一次真实改档。');
    const actionButton=get('work-action');
    if(!state){
      actionButton.disabled=true;actionButton.textContent='执行工单下一动作';
      write('work-hint','先抽封套并装上台面。');
    }else{
      const next=nextAction(state);
      actionButton.disabled=next.kind==='done';
      actionButton.textContent=next.kind==='done'?'20 拍已发完':
        next.kind==='look'?'前读（占 1 停拍）':
        next.kind==='step'?`锁步幅 ${next.step}`:'发一位';
      write('work-hint',next.kind==='done'?'工单完成，可导出 WAV、台账与原位票。':next.reason);
    }
  }
  if(!workMode&&state){
    const glance=state.events.find(event=>event.kind==='look');
    write('peek',glance?`钟 8 前读 · 原值 ${glance.observed} · 一个额外台面工步`:'');
    get('look').disabled=!sourceOf(state).sealed||state.looked||state.clock!==8;
    get('send').disabled=state.clock>=clocks;
    get('change').disabled=state.switched||state.clock>=clocks;
  }

  // common status line
  if(!state){
    write('clock',workMode?'未装封套 · 0 of '+clocks+' 发位':'未装带 · 0 of '+clocks+' 发位');
  }else{
    const stalls=state.serial?stallCount(state):0;
    write('clock',`${state.clock} of ${clocks} 发位 · 当前步幅 ${state.step} · 改档 ${liveGearChanges(state)}/1 · 停拍 ${stalls}`);
  }

  // grids and measurements
  if(state){
    const source=sourceOf(state);
    const readings=visible(state);
    const track=receive(state.events);
    get('source').replaceChildren(...readings.map(slot));
    get('receiver').replaceChildren(...Array.from({length:clocks},(_,i)=>slot(track[i]?.level??null,i)));
    const summary=measure(track,source.samples);
    const labels={quiet:'静段 0-7 绝对误差和（限 14）',ramp:'9-16 最大绝对误差（限 5）',bias:'任意三相邻拍有号和绝对值（限 12）',tail:'尾段 17-19 最大绝对误差（限 4）'};
    get('measure').replaceChildren(...Object.entries(summary).flatMap(([name,value])=>{
      const label=document.createElement('dt'),number=document.createElement('dd');
      label.textContent=labels[name];
      number.textContent=value??'待数据';
      number.dataset.measure=name;
      number.dataset.within=value===null?'pending':value<=limits[name]?'ok':'over';
      return [label,number];
    }));
    const outcome=verdict(summary);
    const verdictLine=get('verdict');
    verdictLine.textContent=outcome.pending?'工单判定：数据未齐，暂缓。':outcome.pass?'工单判定：四项实测全部达标，可签发。':'工单判定：存在超标项，不得签发。';
    verdictLine.dataset.verdict=outcome.pending?'pending':outcome.pass?'pass':'reject';
    if(state.serial)write('stalls',`实际占台停拍数：${stallCount(state)}（前读 1 次；锁步幅是当拍内部动作，不另占停拍）· 真实改档：${liveGearChanges(state)} 次 · 权衡理由：${rationale}`);
    else write('stalls','');

    // log of real actions
    get('log').replaceChildren(...state.events.map(event=>{
      const line=document.createElement('li');
      const detail=event.kind==='bit'
        ?`发位 ${event.bit} · 原样本 ${event.target} · 接收级 ${track[event.clock].level} · 步幅 ${track[event.clock].step}`
        :event.kind==='step'?`锁步幅 ${event.step}（钟 ${event.clock}，${event.clock===0?'开工前锁档':'真实改档'}）`
        :`前读钟 8 原值 ${event.observed}（停拍，不发位）`;
      line.textContent=event.kind==='bit'?`钟 ${event.clock} · ${detail}`:`台面工步 @钟 ${event.clock} · ${detail}`;
      return line;
    }));
  }else{
    get('source').replaceChildren(...Array.from({length:clocks},(_,i)=>slot(null,i)));
    get('receiver').replaceChildren(...Array.from({length:clocks},(_,i)=>slot(null,i)));
    get('measure').replaceChildren();
    write('verdict','');write('stalls','');get('log').replaceChildren();
  }

  const hasBits=!!state?.clock;
  get('play').disabled=!hasBits;
  get('wav').disabled=!hasBits;
  get('csv').disabled=!state;
  get('ticket').disabled=!(state?.serial);
  get('save').disabled=!state;
  renderMeter();
}

// ---- audio and deliveries -----------------------------------------------
const waveBlob=()=>new Blob([wav(receive(state.events))],{type:'audio/wav'});
get('play').addEventListener('click',()=>{
  clearPlayer();
  const url=URL.createObjectURL(waveBlob());
  const player=get('audio');player.src=url;
  player.play().catch(error=>setAudit(error.message));
});
get('wav').addEventListener('click',()=>download('delta-tape-original.wav',waveBlob()));
get('csv').addEventListener('click',()=>download('delta-tape-ledger.csv',new Blob([ledger(state)],{type:'text/csv'})));
get('ticket').addEventListener('click',()=>{
  try{
    const ticket=workOrderTicket(state);
    download('delta-tape-work-order-ticket.json',new Blob([JSON.stringify(ticket,null,2)+'\n'],{type:'application/json'}));
    download('delta-tape-work-order-ticket.txt',new Blob([ticketText(ticket)],{type:'text/plain'}));
  }catch(error){setAudit(error.message);}
});
get('save').addEventListener('click',()=>download(mode==='workorder'?'delta-tape-sealed-shift.json':'delta-tape-calibration-shift.json',new Blob([save(state)],{type:'application/json'})));

fileInput('open',async source=>{
  const raw=await source.text();
  if(!state){setAudit('先把原封套（或校准带）装回台面，再开班重放。');return;}
  const base=state.serial?beginShift(state.serial):mount(state.name);
  const reopened=restore(raw,base);
  state=reopened;clearPlayer();render();
  setAudit('班次已按原策略接做：已花停拍、选中档与已发位均按记录重放，未重复执行。');
});
fileInput('check-wav',async source=>setAudit(inspectWav(state,new Uint8Array(await source.arrayBuffer()))));
fileInput('check-csv',async source=>setAudit(inspectLedger(state,await source.text())));
fileInput('check-ticket',async source=>setAudit(inspectTicket(state,await source.text())));

// ---- independent meter --------------------------------------------------
function readMeterInputs(){
  const parts=Array.from({length:meterBeats},(_,i)=>get('m'+i).value.trim()).filter(part=>part.length);
  return parseReadings(parts.join(' '));
}
function renderMeter(){
  try{
    meterValues=readMeterInputs();
    const meterResult=evaluate(meterValues);
    get('meter-report').textContent=instrumentReport(meterValues);
    get('meter-report').dataset.verdict=meterResult.verdict;
  }catch(error){
    get('meter-report').textContent=error.message;
    get('meter-report').dataset.verdict='pending';
  }
}
for(let i=0;i<meterBeats;i++)get('m'+i).addEventListener('input',renderMeter);
get('meter-run').addEventListener('click',renderMeter);
// Same final total and same single-beat peak, different prefix conclusions.
const passSample=[1,2,-3,0];     // prefixes 1,3,0,0 -> all <= 3
const rejectSample=[3,3,-3,-3]; // prefixes 3,6,3,0 -> reject at beat 2; total 0, peak 3
function loadSample(values){
  values.forEach((value,i)=>{get('m'+i).value=value;});
  renderMeter();
  setAudit(`示例装入：终值合计 ${values.reduce((a,b)=>a+b,0)}，单拍峰值 ${Math.max(...values.map(Math.abs))}；注意两组的总和与峰值相同，前缀结论不同。`);
}
get('meter-pass-sample').addEventListener('click',()=>loadSample(passSample));
get('meter-reject-sample').addEventListener('click',()=>loadSample(rejectSample));
fileInput('meter-file',async source=>{
  const values=parseReadings(await source.text());
  values.forEach((value,i)=>{get('m'+i).value=value;});
  for(let i=values.length;i<meterBeats;i++)get('m'+i).value='';
  renderMeter();
});

render();
