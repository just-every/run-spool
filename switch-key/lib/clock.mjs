import {execFileSync} from 'node:child_process';
import {chmodSync,closeSync,openSync,writeFileSync,writeSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const here=dirname(fileURLToPath(import.meta.url));

/** Compile the clock, and make a workerd that runs under it. Node keeps the real clock. */
export function movedClock(directory,workerd,start) {
 const library=resolve(directory,'clock.so'),control=resolve(directory,'clock'),launcher=resolve(directory,'workerd');
 execFileSync('cc',['-O2','-shared','-fPIC','-o',library,resolve(here,'clock.c'),'-ldl']);
 let realBase=0,movedBase=0,rate=1,file;
 const write=(at,speed)=>{
  realBase=Date.now();movedBase=at;rate=speed;
  const page=Buffer.alloc(24);
  page.writeBigInt64LE(BigInt(realBase)*1000000n,0);
  page.writeBigInt64LE(BigInt(Math.round(at))*1000000n,8);
  page.writeBigInt64LE(BigInt(Math.round(speed*1e6)),16);
  writeSync(file,page,0,24,0);
 };
 writeFileSync(control,Buffer.alloc(24));
 file=openSync(control,'r+');
 write(start,1);
 writeFileSync(launcher,`#!/bin/sh\nSWITCH_KEY_CLOCK='${control}' LD_PRELOAD='${library}' exec '${workerd}' "$@"\n`);
 chmodSync(launcher,0o755);
 return {
  launcher,
  now:()=>movedBase+(Date.now()-realBase)*rate,
  /** Move to a time. Time never runs backwards: a late move keeps the present time. */
  set(at,speed=1){write(Math.max(at,this.now()),speed);return this.now()},
  close(){closeSync(file)},
 };
}
