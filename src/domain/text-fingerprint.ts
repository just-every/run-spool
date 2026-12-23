/** Four independent 32-bit streams make keys compact without retaining untrusted paths, source or messages. Each part
 * is bounded before hashing, so a huge URL cannot turn one event into unbounded key storage or hashing work. */
export function fingerprint(parts:string[]) {
  let a=0x811c9dc5,b=0x9e3779b9,c=0x85ebca6b,d=0xc2b2ae35;
  const mix=(value:number)=>{a=Math.imul(a^value,0x01000193);b=Math.imul(b^value,0x5bd1e995);c=Math.imul(c^value,0x27d4eb2d);d=Math.imul(d^value,0x165667b1)};
  for(const part of parts){const length=Math.min(part.length,4096);mix(length);for(let i=0;i<length;i++)mix(part.charCodeAt(i));mix(0xffff)}
  const finish=(value:number)=>{value^=value>>>16;value=Math.imul(value,0x7feb352d);value^=value>>>15;value=Math.imul(value,0x846ca68b);value^=value>>>16;return(value>>>0).toString(16).padStart(8,'0')};
  return finish(a)+finish(b)+finish(c)+finish(d);
}
