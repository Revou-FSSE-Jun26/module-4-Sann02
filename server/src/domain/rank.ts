const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const base=BigInt(alphabet.length);
const width=16;
const ceiling=base**BigInt(width)-1n;

function decode(key:string):bigint {
  if(key.length!==width) throw new Error(`rank key must be ${width} base-62 characters`);
  let value=0n;
  for(const char of key){
    const digit=alphabet.indexOf(char);
    if(digit<0) throw new Error('rank key contains a non-base-62 character');
    value=value*base+BigInt(digit);
  }
  return value;
}
function encode(value:bigint):string {
  if(value<0n||value>ceiling) throw new Error('rank key is outside its representable range');
  let remaining=value, key='';
  for(let index=0;index<width;index++){
    key=alphabet[Number(remaining%base)]+key;
    remaining/=base;
  }
  return key;
}

export function rankBetween(left:string|null,right:string|null):string|null {
  const low=left===null?0n:decode(left);
  const high=right===null?ceiling:decode(right);
  if(low>=high||high-low<=1n) return null;
  return encode((low+high)/2n);
}

export function rebalanceRankKeys(ids:readonly string[]):Map<string,string> {
  if(new Set(ids).size!==ids.length) throw new Error('ranked IDs must be unique');
  if(BigInt(ids.length+1)>=ceiling) throw new Error('too many items to rank');
  const step=ceiling/BigInt(ids.length+1);
  return new Map(ids.map((id,index)=>[id,encode(step*BigInt(index+1))]));
}
