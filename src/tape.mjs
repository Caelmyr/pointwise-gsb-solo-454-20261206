const lead=[0,1,0,-1,0,1,0,-1];
const originals={
  'Sealed sleeve A':{sealed:true,samples:[...lead,0,4,9,15,20,17,11,5,0,0,0,0]},
  'Sealed sleeve B':{sealed:true,samples:[...lead,2,4,7,15,21,15,11,4,1,0,0,0]},
  'Visible calibration':{sealed:false,samples:[...Array(12).fill(-24),...Array(8).fill(24)]},
};
export const names=Object.keys(originals);
export const clocks=20;
export function tape(name){
  if(!Object.hasOwn(originals,name))throw new RangeError('Choose a registered tape.');
  const {sealed,samples}=originals[name];return {sealed,samples:[...samples]};
}

// Sealed sleeve registry. The operator bench only ever sees an opaque serial;
// the mapping to a named tape stays inside the sealed envelope. A page reload
// remints the serials so a serial can never become a stable tape label.
const sleeveNames=names.filter(name=>originals[name].sealed);
let registry=new Map();
let minted=0;
function mint(rng){
  do{
    const digits=Array.from({length:6},()=>Math.floor(rng()*10)).join('');
    const serial=`SLV-${digits}`;
    if(!registry.has(serial)){
      const name=sleeveNames[minted%sleeveNames.length];
      minted+=1;registry.set(serial,name);return {serial,name};
    }
  }while(true);
}
export function mountSleeve(rng=Math.random){
  if(typeof rng!=='function')throw new RangeError('The sleeve registry needs an original random source.');
  return mint(rng);
}
export function resolveSleeve(serial){
  const name=registry.get(serial);
  if(!name)throw new RangeError('Open the shift against an original sealed sleeve currently mounted on the bench.');
  return name;
}
export function sleeveTape(serial){return tape(resolveSleeve(serial));}
export function _resetSleevesForAudit(){registry=new Map();minted=0;}
