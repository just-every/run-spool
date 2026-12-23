import { folded } from './generated.mjs';
import { policy, schemaIdentity } from './catalogue.mjs';
import { splitStatements } from './sql-text.mjs';

// Replays a chosen sequence of the destination's migrations, in recorded order,
// into a scratch database and returns the resulting archive schema identity.
// Node runners only: restore uses it to place an older archive within the
// destination's history (see bridge.mjs). plan: [{name,statements,sha256?}],
// sha256 being the migration file's hash where the runner read the file.
export function migrationReplay(plan,input,{dataOnly=[]}={}) {
  const config=policy(input),sqlite='node:sqlite';
  const files=new Map(plan.map(migration=>[migration.name,migration]));
  return {names:plan.map(migration=>migration.name),dataOnly,aliases:name=>files.get(name).aliases,statements:name=>files.get(name).statements,sha256:name=>files.get(name).sha256,async schemaAfter(names,options) {
    const {DatabaseSync}=await import(sqlite);
    const scratch=new DatabaseSync(':memory:');
    const db={prepare:sql=>{const query=scratch.prepare(sql);let values=[];return {bind(...args){values=args;return this;},async all(){return {results:query.all(...values)};}};}};
    try {
      for(const name of names)for(const sql of files.get(name).statements)scratch.exec(sql);
      return await schemaIdentity(db,config,options);
    }finally{scratch.close();}
  },
  // Inspect the real schema immediately before each requested statement.
  // Equal SQL text can occur on both sides of a trigger change.
  async statementSources(requests) {
    const {DatabaseSync}=await import(sqlite);
    const scratch=new DatabaseSync(':memory:');
    const snapshots=[],pending=new Map();
    requests.forEach(({migration,index,table,sql},position)=>{
      if(!pending.has(migration))pending.set(migration,new Map());
      pending.get(migration).set(index,{table,position,sql});
    });
    try {
      for(const {name,statements} of plan) {
        const points=pending.get(name);
        if(!points){for(const sql of statements)scratch.exec(sql);continue;}
        for(const [index,sql] of statements.flatMap(splitStatements).entries()) {
          const point=points.get(index);
          if(point && point.sql===sql)snapshots[point.position]=statementSource(scratch,point.table);
          scratch.exec(sql);
        }
        pending.delete(name);
        if(!pending.size)break;
      }
      return snapshots;
    }finally{scratch.close();}
  },
  // The rows the whole replay leaves in each requested table, as sorted images (legacy-safety.mjs).
  // A table the replay lacks, or one holding more than `limit` rows, has no entry.
  async rowImages(requests,limit) {
    const {DatabaseSync}=await import(sqlite);
    const scratch=new DatabaseSync(':memory:'),found=new Map();
    try {
      for(const migration of plan)for(const sql of migration.statements)scratch.exec(sql);
      for(const {name,columns} of requests) {
        try {
          const rows=scratch.prepare(`SELECT json_array(${columns.map(c=>`quote("${c.replaceAll('"','""')}")`).join(',')}) AS image FROM "${name.replaceAll('"','""')}" LIMIT ?`).all(limit+1).map(r=>r.image);
          if(rows.length<=limit)found.set(name,rows.sort());
        }catch{}
      }
      return found;
    }finally{scratch.close();}
  }};
}

function statementSource(scratch,table) {
  const shadow=scratch.prepare("SELECT 1 FROM temp.sqlite_schema WHERE type IN ('table','view') AND name=? COLLATE NOCASE").get(table);
  const source=scratch.prepare("SELECT sql FROM main.sqlite_schema WHERE type='table' AND name=? COLLATE NOCASE").get(table);
  if(shadow || !source)return;
  const active=['main','temp'].flatMap(schema=>scratch.prepare(
    `SELECT sql, tbl_name FROM ${schema}.sqlite_schema WHERE type='trigger'`
  ).all());
  return {sql:source.sql,triggers:active.filter(row=>folded(row.tbl_name)===folded(table)).map(row=>row.sql),
    allTriggers:active.map(row=>row.sql)};
}
