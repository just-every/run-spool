// Serialized into the emitted-Worker harness, once per invocation. Local D1 has none of the hosted
// limits, so this binding refuses what hosted D1 refuses: https://developers.cloudflare.com/d1/platform/limits/
// (Workers Paid: 1,000 queries per invocation, where one batch() is one query; 100 bound parameters,
// 100 KB of SQL and a 2 MB value per statement).
export function hostedDatabase(db) {
 const text=new TextEncoder();
 const metrics={calls:0,statements:0,largestBatch:0,batchBytes:0,rowsRead:0,milliseconds:0};
 const cost=values=>values.reduce((sum,value)=>sum+(typeof value==='string'?text.encode(value).length:8),0);
 function admit(statements,batch) {
  if(++metrics.calls>1000)throw new Error('D1_ERROR: Too many API requests by single Worker invocation.');
  metrics.statements+=statements.length;
  if(batch)metrics.largestBatch=Math.max(metrics.largestBatch,statements.length);
  let bytes=0;
  for(const {sql,values} of statements){
   const size=text.encode(sql).length;bytes+=size+cost(values);
   if(size>100_000)throw new Error('D1_ERROR: statement too long: SQLITE_TOOBIG');
   if(values.length>100)throw new Error('D1_ERROR: too many SQL variables: SQLITE_ERROR');
   if(values.some(value=>typeof value==='string'&&text.encode(value).length>2_000_000))throw new Error('D1_ERROR: string or blob too big: SQLITE_TOOBIG');
  }
  if(batch)metrics.batchBytes=Math.max(metrics.batchBytes,bytes);
 }
 const spent=meta=>{metrics.rowsRead+=meta?.rows_read??0;metrics.milliseconds+=meta?.duration??0;};
 function prepared(statement,sql,values=[]) {
  // Application code may hold a statement behind a Proxy, so a batch reads D1's own two properties.
  const wrap={bind:(...args)=>prepared(statement.bind(...args),sql,args),statement:sql,params:values};
  wrap.first=async column=>{admit([{sql,values}]);const result=await statement.all(),row=result.results[0];spent(result.meta);return row===undefined?null:column===undefined?row:row[column];};
  wrap.raw=async(...args)=>{admit([{sql,values}]);return statement.raw(...args);};
  for(const op of ['all','run'])wrap[op]=async()=>{admit([{sql,values}]);const result=await statement[op]();spent(result.meta);return result;};
  return wrap;
 }
 return {metrics,database:{prepare:sql=>prepared(db.prepare(sql),sql),
  batch:async list=>{const known=list.map(item=>({sql:item.statement,values:item.params}));admit(known,true);
   const results=await db.batch(known.map(({sql,values})=>values.length?db.prepare(sql).bind(...values):db.prepare(sql)));
   for(const result of results)spent(result.meta);return results;},
 }};
}
