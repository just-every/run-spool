import { REDACTED, keyedSecrets } from './scrub-keyed.ts';
import { scrubNumbers } from './scrub-number.ts';
// D1 stores UTF-8: repair orphan UTF-16 units before crossing that boundary.
export const bounded=(value:string,limit=1000)=>value.slice(0,limit).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,'�');

// The scrubber before 12 Oct 2026 wrote name=[redacted] over one word and kept
// the next, which in rows stored then may be the secret after a scheme word or
// =>. That next word is redacted when it is not a plain lowercase word.
const legacyResidue=/(?<![A-Za-z0-9_])((?:password|passwd|secret|token|api[_-]?key)=\[redacted\]) ([A-Za-z0-9_+\/.-]+={0,2})(?=[\s,;]|$)/gi;
// Basic credentials are base64 of user:password; decode to tell them from prose.
function basicCredential(value:string){
  try { const text=atob(value.replace(/-/g,'+').replace(/_/g,'/')); return text.length>1&&/^[\x20-\x7e]*:[\x20-\x7e]*$/.test(text); } catch { return false; }
}
// A bearer credential is anything but a short plain word ("Bearer of bad news").
const bearerWord=/^[A-Za-z][a-z]{0,14}[.:!?]?$/;
// Armored private keys (PEM, OpenSSH, PGP) and PuTTY key files.
const privateKey=/-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|$)|PuTTY-User-Key-File-\d+:[\s\S]*?(?:Private-MAC:[ \t]*[0-9a-f]*|$)/g;
// Webhook URLs whose path is the credential keep only the service prefix.
const credentialPath=/\b(https?:\/\/(?:hooks\.slack\.com\/(?:services|workflows|triggers)|(?:[a-z0-9-]+\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks|[a-z0-9-]+\.webhook\.office\.com\/webhookb2|outlook\.office(?:365)?\.com\/webhook|hooks\.zapier\.com\/hooks\/catch)\/)(?!\[redacted\])[^\s)"'<>]+/gi;
// Shapes that are credentials wherever they appear.
const bareTokens=/\beyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*|(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,}|glpat-[A-Za-z0-9_-]{20,}|xox[abeoprs]-[A-Za-z0-9-]{10,}|xapp-[A-Za-z0-9-]{10,}|(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|whsec_[A-Za-z0-9+/=]{20,}|sk-[A-Za-z0-9_-]{20,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|npm_[A-Za-z0-9]{30,}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}|hf_[A-Za-z0-9]{30,}|pypi-[A-Za-z0-9_-]{50,})(?![A-Za-z0-9])/g;
export function scrub(value: string): string { return scrubText(value,1000); }
/** Explicit larger bound for structured SDK values; normal text stays at 1000. */
export function scrubText(value: string, limit: number): string {
  const text=bounded(value,limit)
    .replace(privateKey,'[private key]')
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/?#@]+@/gi,`$1${REDACTED}@`)
    .replace(credentialPath,`$1${REDACTED}`)
    .replace(/https?:\/\/[^\s)]+/gi, value => { try { const u = new URL(value); return `${u.origin}${u.pathname}` } catch { return '[url]' } })
    .replace(bareTokens,REDACTED);
  return bounded(scrubNumbers(keyedSecrets(text).replace(legacyResidue,(match,marker:string,word:string)=>/^[a-z]+$/.test(word)?match:`${marker} ${REDACTED}`)
    .replace(/\b(bearer)\s+([^\s,;]+)/gi,(match,word:string,credential:string)=>credential===REDACTED||bearerWord.test(credential)?match:`${word} ${REDACTED}`)
    .replace(/\b(Basic)\s+([A-Za-z0-9+/_-]{4,}={0,2})(?![A-Za-z0-9+/=_-])/g,(match,word:string,credential:string)=>basicCredential(credential)?`${word} ${REDACTED}`:match)
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')),limit);
}

// Capture only. Historical reads and archive validation use the original scrubber.
const browserFile=/\.(?:html?|xhtml|php|aspx?|jsp|[cm]?js|css|map|json|xml|svg|png|jpe?g|webp|gif|ico|pdf|wasm|woff2?)$/i;
const rootedPath=/(?:^|[('=:\[{,])(?:\.{1,2}|#!?)?\//;
// A comparison or call can disambiguate a file-like property (result.json?.status===404).
const optionalUse=/^\?\.(?:(?:[\w$]+|\[\d+\])(?:\??\.[\w$]+|(?:\?\.)?\[\d+\])*)?\s*(?:[!=]=|[<>]|\()/;
function stripTarget(word:string,text:string,offset:number,target:boolean):string {
  let cut=word.search(/[?#]/);
  if(cut<0)return word;
  // A hash router starts a path. Keep that path, then strip its own suffix.
  if(/^#!?\//.test(word.slice(cut))&&(!cut||/[('=:\[{,]/.test(word[cut-1]))){
   const next=word.slice(cut+1).search(/[?#]/);
   if(next<0)return word;
   cut+=next+1;
  }
  const path=word.slice(0,cut),tail=word.slice(cut);
  // A slash between words alone is ambiguous (read/write#EIO). Accept
  // explicit paths, browser filenames, HTTP targets and form parameters.
  const explicit=rootedPath.test(path)||browserFile.test(path);
  const expression=tail.startsWith('?.')&&(!explicit||(!path.includes('/')&&optionalUse.test(text.slice(offset+cut))));
  if(!target&&expression)return word;
  const parameter=/^\?[^?&#=!:]*(?:=(?!=)|&(?!&))/.test(tail);
  const relative=path.includes('/')&&tail.startsWith('?')&&tail.length>1;
  if(!explicit&&!target&&!parameter&&!relative)return word;
  return path+(tail.match(/['),.;!\]}]{1,4}$/)?.[0]??'');
}

// Serialized fields can span words. Scan their boundaries and quoted operands
// together so an escaped double quote inside a single-quoted URL stays data.
const beforeOperand=/[({\[,:=+]/;
function endsOperand(word:string,end:number,target:boolean){
 // In an HTTP target, kids'+books is form data. In a call, + can
 // concatenate the next operand immediately after the closing quote.
 if(word[end]==='+')return !target;
 return end===word.length||/[,)\]};:]/.test(word[end])||/^[.!]+$/.test(word.slice(end));
}
export function stripRelativeQueries(text:string):string {
 let serialized=false;
 return text.replace(/(?:\\["\\]|[^\s"`<>])+/g,(word,offset:number)=>{
  if(!/[?#"]/.test(word))return word;
  const target=/\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) "?$/.test(text.slice(Math.max(0,offset-10),offset));
  let result='',start=0,open='';
  for(const match of word.matchAll(/\\+['"]?|'/g)){
   const quote=match[0].at(-1),slashes=match[0].length-1;
   if(quote==='\\')continue;
   // A field delimiter has one escape. Within that field a literal
   // double quote has three, and each original backslash became four.
   const field=quote==='"'&&slashes%4===1;
   let delimiter:string;
   if(quote==="'"){
    if(slashes%(serialized?8:2)!==0)continue;
    delimiter="'";
   }else if(field)delimiter='\\"';
   else{
    if(!serialized||slashes%8!==3)continue;
    delimiter='\\'.repeat(3)+'"';
   }
   const end=match.index+match[0].length,at=end-delimiter.length;
   const part=word.slice(start,at);
   let cleaned=part;
   const closesField=field&&serialized;
   if(closesField||open){
    if(!closesField&&(open!==delimiter||!endsOperand(word,end,target)))continue;
    if(closesField)serialized=false;
    cleaned=stripTarget(part,text,offset+start,target);
    open='';
   }else{
    if(at!==start&&!beforeOperand.test(word[at-1]))continue;
    // A quote in an unquoted query cannot start a new field or operand.
    if(stripTarget(part,text,offset+start,target)!==part)continue;
    if(field)serialized=true;
    else open=delimiter;
   }
   result+=cleaned+delimiter;
   start=end;
  }
  return result+stripTarget(word.slice(start),text,offset+start,target);
 });
}
export function scrubCaptureText(text:string):string {
 return scrub(stripRelativeQueries(bounded(text)));
}
