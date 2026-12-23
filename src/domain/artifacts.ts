import { createNativeDiagnoser, isJava } from './native-symbols/diagnose';
import { sourceDiagnostics } from './path-mappings';
import { AnyMap, originalPositionFor, decodedMappings, traceSegment, type TraceMap } from '@jridgewell/trace-mapping';
import { scrub, type Envelope, type Frame } from './privacy';
import { sourceMapFile } from './source-map-path';
import type { FunctionScopes } from './source-map-functions';
import { artifactNameKey, frameArtifactNames } from './sentry-cli/names';
import { mapHasTooMany, mapTooLarge, sourceMapByteLimit } from './source-map-limit';
import { readMap } from './source-map-payload';
// Decoded together these stay inside a Worker's 128 MB beside the map itself.
const budget={sources:5000,names:50000,'mapping bytes':2097152,'generated lines':100000,segments:400000};
export function validateMap(map:any): string {
 const text=JSON.stringify(map),bytes=text?new TextEncoder().encode(text).length:0;
 if(!text)throw new Error('Unsupported Source Map V3');
 if(bytes>sourceMapByteLimit)throw new Error(mapTooLarge(bytes));
 // Every flat map admitted by the previous parser keeps its path grammar.
 const legacyFlat=map?.version===3&&!('sections' in map)&&bytes<=262144&&Array.isArray(map.sources)&&map.sources.length<=100&&Array.isArray(map.names)&&map.names.length<=10000&&typeof map.mappings==='string'&&map.mappings.length<=131072&&map.mappings.split(';').length<=10000&&map.mappings.split(',').length<=20000;
 const used={sources:0,names:0,'mapping bytes':0,'generated lines':0,segments:0};let sections=0;
 const spend=(kind:keyof typeof budget,count:number)=>{used[kind]+=count;if(used[kind]>budget[kind])throw new Error(mapHasTooMany(kind,used[kind],budget[kind]));};
 const bounded=(value:any)=>Number.isSafeInteger(value)&&value>=0&&value<=10000000;
 function check(input:any,depth=0,baseLine=0){
  if(!input||input.version!==3||depth>4||(!legacyFlat&&input.file!==undefined&&(typeof input.file!=='string'||input.file.length>2048)))throw new Error('Unsupported Source Map V3');
  if('sections' in input){
   if(!Array.isArray(input.sections)||!input.sections.length||Object.keys(input).some(k=>!['version','file','sections'].includes(k)))throw new Error('Invalid indexed map');
   let previous={line:-1,column:0};
   for(const section of input.sections){
    if(++sections>128||!section||Object.keys(section).sort().join()!=='map,offset'||!section.offset||Object.keys(section.offset).sort().join()!=='column,line'||!bounded(section.offset.line)||!bounded(section.offset.column)||baseLine+section.offset.line>=budget['generated lines']||section.offset.line<previous.line||(section.offset.line===previous.line&&section.offset.column<=previous.column))throw new Error('Invalid indexed map offset or parser budget');
    previous=section.offset;check(section.map,depth+1,baseLine+section.offset.line);
   }
   return;
  }
  if(!Array.isArray(input.sources)||!input.sources.length||input.sources.some((s:any)=>typeof s!=='string'||(!legacyFlat&&s.length>2048))||!Array.isArray(input.names)||input.names.some((s:any)=>typeof s!=='string')||typeof input.mappings!=='string'||(input.sourceRoot!==undefined&&(typeof input.sourceRoot!=='string'||(!legacyFlat&&input.sourceRoot.length>2048)))||Object.keys(input).some(k=>!['version','file','sourceRoot','sources','sourcesContent','names','mappings','ignoreList','x_google_ignoreList'].includes(k)))throw new Error('Unsupported Source Map V3');
  spend('sources',input.sources.length);spend('names',input.names.length);spend('mapping bytes',input.mappings.length);
  if((legacyFlat?Boolean(input.sourcesContent):input.sourcesContent!=null)&&(!Array.isArray(input.sourcesContent)||input.sourcesContent.some((s:any)=>s!==null&&typeof s!=='string')))throw new Error('Invalid source content');
  for(const key of ['ignoreList','x_google_ignoreList'])if(input[key]!==undefined&&(!Array.isArray(input[key])||input[key].some((i:any)=>!Number.isSafeInteger(i)||i<0||i>=input.sources.length)))throw new Error('Invalid ignore list');
  // One pass over the text: a map of this size must not cost a string per segment.
  const mappings:string=input.mappings;let lines=1,segments=0,first=true,start=0,run=0,scalar=0,factor=1;
  for(let at=0;at<=mappings.length;at++){
   const char=at===mappings.length?59:mappings.charCodeAt(at);
   if(char===44||char===59){
    if(run)throw new Error('Unterminated VLQ integer');
    if(at>start)segments++;else if(char===44||!first)throw new Error('Empty map segment');
    first=char===59;if(first&&at<mappings.length)lines++;start=at+1;continue;
   }
   const code=digits[char]??-1;if(code<0)throw new Error('Invalid VLQ character');
   scalar+=(code&31)*factor;if(++run>6||scalar>20000001)throw new Error('VLQ integer exceeds supported coordinate budget');
   if(code&32)factor*=32;else{run=0;scalar=0;factor=1;}
  }
  spend('generated lines',lines);spend('segments',segments);
  checkCoordinates(new AnyMap(input));
 }
 function checkCoordinates(traced:ReturnType<typeof AnyMap>){
  const decoded=decodedMappings(traced);
  if(decoded.length>budget['generated lines'])throw new Error(mapHasTooMany('generated lines',decoded.length,budget['generated lines']));
  for(const line of decoded)for(const segment of line)if(![1,4,5].includes(segment.length)||segment.some(n=>!bounded(n))||(segment.length>=4&&(segment[1]!>=traced.sources.length||segment[2]!>=10000000))||(segment.length===5&&segment[4]!>=traced.names.length))throw new Error('Invalid decoded mapping');
 }
 check(map);if('sections' in map)checkCoordinates(new AnyMap(map));return text;
}
const digits=new Int8Array(128).fill(-1);
Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',(char,value)=>{digits[char.charCodeAt(0)]=value});
export async function diagnose(db:D1Database, project:string, event:Envelope): Promise<any[]> {
  return createDiagnoser(db,project)(event);
}
// Share only reads started by this diagnosis operation (or packet request).
// A new caller gets fresh artifact state, including maps uploaded since its last read.
export function createDiagnoser(db:D1Database, project:string) {
  const nativeDiagnose = createNativeDiagnoser(db,project);
  const artifacts = new Map<string, Promise<any>>();
  const identities = new Map<string, Promise<any>>();
  const scopes = new Map<string, FunctionScopes>();
  const names = new Map<string, Promise<string|null>>();
  const named = new Map<string, Promise<boolean>>();
  const byName = (event:Envelope, file:string) => {
    const key = JSON.stringify([event.release,event.build,file]);
    if (!names.has(key)) names.set(key,(async()=>{
      // Most releases hold no URL-named map: one lookup per release and dist spares the per-file ones.
      const scope = JSON.stringify([event.release,event.build]);
      if (!named.has(scope)) named.set(scope,db.prepare("SELECT 1 FROM artifacts WHERE project=? AND release=? AND build=? AND debug LIKE 'url:%' LIMIT 1").bind(project,event.release,event.build).first().then(Boolean));
      if (!await named.get(scope)) return null;
      const candidates = await Promise.all(frameArtifactNames(file).map(artifactNameKey));
      if (!candidates.length) return null;
      const found = await db.prepare('SELECT debug FROM artifacts WHERE project=? AND release=? AND build=? AND debug IN (SELECT value FROM json_each(?)) ORDER BY debug LIMIT 1').bind(project,event.release,event.build,JSON.stringify(candidates)).first<{debug:string}>();
      return found?.debug ?? null;
    })());
    return names.get(key)!;
  };
  // A decoded map is many times its stored size: hold one, and never decode two at once.
  let open: { digest:string; traced:Promise<TraceMap> } | undefined, turn: Promise<unknown> = Promise.resolve();
  const withMap = (row:{payload:string;digest:string}, work:(traced:Promise<TraceMap>)=>Promise<void>) => {
    const done = turn.then(() => {
      if (open?.digest !== row.digest) open = {digest:row.digest,traced:readMap(row.payload).then(map=>new AnyMap(map))};
      return work(open.traced);
    });
    turn = done.catch(()=>{});
    return done;
  };
  return async (event:Envelope, frames:Frame[]=event.frames): Promise<any[]> => {
    if (event.language) return sourceDiagnostics(db,project,event);
    if (isJava(event)) return nativeDiagnose(event,frames);
    const results:any[]=[], places=new Map<string,number[]>();
    for(const [at,frame] of frames.entries()){
      // Without a debug ID, a release/dist artifact named by the frame's file URL (`~/static/app.js`) identifies the map.
      const debugId = frame.debugId ?? await byName(event,frame.file);
      if(!debugId) results[at]={generated:frame,status:'missing_debug_id'};
      else places.set(debugId,[...places.get(debugId)??[],at]);
    }
    for(const [debugId,held] of places){
      const key = JSON.stringify([event.release,event.build,debugId]);
      if (!artifacts.has(key) && artifacts.size>=8) artifacts.delete(artifacts.keys().next().value!);
      if (!artifacts.has(key)) artifacts.set(key,db.prepare('SELECT payload,digest FROM artifacts WHERE project=? AND release=? AND build=? AND debug=?').bind(project,event.release,event.build,debugId).first<any>());
      const row = await artifacts.get(key);
      if(!row) {
        if (!identities.has(debugId)) identities.set(debugId,db.prepare('SELECT 1 FROM artifacts WHERE project=? AND debug=?').bind(project,debugId).first());
        const elsewhere = await identities.get(debugId);
        for(const at of held)results[at]={generated:frames[at],status:elsewhere?'identity_mismatch':'missing_artifact'};
        continue;
      }
      await withMap(row,async opened=>{for(const at of held)results[at]=await locate(opened,row,frames[at]!)});
    }
    return results;
    async function locate(opened:Promise<TraceMap>, row:any, frame:Frame) {
      try {
        const traced = await opened, original = originalPositionFor(traced,{line:frame.line,column:frame.column!});
        if(original.line===null) return {generated:frame,status:'unmapped_position',artifactDigest:row.digest};
        const segment = traceSegment(traced,frame.line-1,frame.column!), sourceIndex = segment && segment.length >= 4 ? segment[1] : undefined;
        const source = sourceIndex === undefined ? null : traced.sourcesContent?.[sourceIndex];
        let name: string | null = null;
        if (typeof source === 'string') {
          const key = `${row.digest}:${sourceIndex}`;
          if (!scopes.has(key) && scopes.size>=8) scopes.delete(scopes.keys().next().value!);
          if (!scopes.has(key)) {
           const { functionScopes } = await import('./source-map-functions');
           scopes.set(key,functionScopes(source,sourceMapFile(original.source??'')));
          }
          name = scopes.get(key)!(original.line,original.column!);
        }
        return {generated:frame,status:'mapped',original:{file:sourceMapFile(original.source??''),line:original.line,column:original.column,function:scrub(name??frame.function)},artifactDigest:row.digest};
      } catch { return {generated:frame,status:'invalid_artifact',artifactDigest:row.digest} }
    }
  };
}
