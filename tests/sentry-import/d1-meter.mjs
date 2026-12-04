// Serialized into the local emitted-Worker harness. Measure returned values
// at the D1 binding, before application code parses the rows.
export function meteredDatabase(db) {
 const native=new WeakMap(),text=new TextEncoder();
 const metrics={statements:0,rows:0,bytes:0,rowsRead:0};
 function measure(value,meta) {
  metrics.statements++;metrics.rowsRead+=meta?.rows_read??0;
  if(value==null)return;
  const rows=Array.isArray(value)?value:[value];
  metrics.rows+=rows.length;
  for(const row of rows)metrics.bytes+=text.encode(JSON.stringify(row)).length;
 }
 function prepared(stmt) {
  const wrap={
   bind:(...args)=>prepared(stmt.bind(...args)),
   first:async(column)=>{const result=await stmt.all(),row=result.results[0];
    const value=row===undefined?null:column===undefined?row:row[column];measure(value,result.meta);return value;},
   raw:async(...args)=>{const rows=await stmt.raw(...args);measure(rows);return rows;},
  };
  for(const op of ['all','run'])wrap[op]=async(...args)=>{const result=await stmt[op](...args);measure(result.results,result.meta);return result;};
  native.set(wrap,stmt);return wrap;
 }
 return {metrics,database:{prepare:q=>prepared(db.prepare(q)),
  batch:async statements=>{const results=await db.batch(statements.map(s=>native.get(s)));for(const r of results)measure(r.results,r.meta);return results;},
 }};
}
