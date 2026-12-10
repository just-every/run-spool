import { useState } from 'react';
import { hash } from '../../domain/privacy';
import { receiptLabel } from './CaptureReceipts';
import type { Request } from './shared';

type Receipt = {outcome:'verified';project:string;release:string;build:string;sampleId:string;checkedAt:string};

export function IntakeProof({project,ingestKey,release,build,request,disabled,registerRelease,onCheckingChange}:{
 project:string;ingestKey:string;release:string;build:string;request:Request;
 disabled?:boolean;registerRelease?:boolean;onCheckingChange?:(checking:boolean)=>void;
}) {
 const [checking,setChecking] = useState(false);
 const [receipt,setReceipt] = useState<Receipt|null>(null);
 const [failure,setFailure] = useState('');
 async function verify() {
  setChecking(true);
  onCheckingChange?.(true);
  setReceipt(null);
  setFailure('');
  try {
   const path = `/api/projects/${encodeURIComponent(project)}`;
   if (registerRelease) await request(`${path}/releases`,'POST',{name:release,build});
   const result = await request(`${path}/intake-proof`,'POST',{release,build,ingestKeySha256:await hash(ingestKey)});
   setReceipt(result);
  } catch (error) {
   setFailure(receiptLabel((error as Error).message));
  } finally {
   setChecking(false);
   onCheckingChange?.(false);
  }
 }
 return <div className="send-test">
  <button className="text-button" type="button" disabled={disabled || checking || !ingestKey || !release || !build} onClick={() => void verify()}>{checking ? 'Checking…' : 'Verify intake quietly'}</button>
  <p className="muted">{registerRelease && <>Registers release <code>{release}</code> build <code>{build}</code> if needed. </>}Checks a synthetic sample without creating an issue or sending alerts.</p>
  <p role="status">{failure ? `Intake check failed. ${failure}` : receipt ? <>Intake verified for <code>{receipt.release}</code> build <code>{receipt.build}</code>. Receipt <code>{receipt.sampleId}</code>.</> : ''}</p>
 </div>;
}
