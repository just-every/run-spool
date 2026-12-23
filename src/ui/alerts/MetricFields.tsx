import { Field } from '../workbench/shared';
import { measure,measures,type MetricDraft } from './metricDraft';
export function MetricFields({value,onChange,disabled}:{value:MetricDraft;onChange:(v:MetricDraft)=>void;disabled:boolean}){
 const set=(patch:Partial<MetricDraft>)=>onChange({...value,...patch});
 return <>
 <label className="form-field">Project metric<select aria-label="Project metric" value={value.aggregate} disabled={disabled} onChange={e=>set(measure(e.target.value))}>{Object.entries(measures).map(([aggregate,{label}])=><option key={aggregate} value={aggregate}>{label}</option>)}</select></label>
 <label className="form-field">Threshold comparison<select aria-label="Threshold comparison" value={value.thresholdType} disabled={disabled} onChange={e=>set({thresholdType:e.target.value as MetricDraft['thresholdType']})}><option value="above">Above</option><option value="below">Below</option></select></label>
 {(['critical','warning','resolve'] as const).map(key=><Field key={key} label={`${key[0].toUpperCase()+key.slice(1)} threshold${key==='critical'?'':' (optional)'}`} type="number" step="any" required={key==='critical'} value={value[key]} disabled={disabled} onChange={e=>set({[key]:e.target.value})}/>)}
 {value.dataset==='transactions'&&<><label className="form-field">Transaction comparison<select aria-label="Transaction comparison" value={value.transactionMatch} disabled={disabled} onChange={e=>set({transactionMatch:e.target.value})}>{['glob','eq','prefix'].map(op=><option key={op} value={op}>{op}</option>)}</select></label>
 <Field label="Transaction pattern" placeholder="/v1/*" value={value.transaction} disabled={disabled} onChange={e=>set({transaction:e.target.value})}/></>}
 </>;
}
