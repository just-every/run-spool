// What changed between the kept truth and a new measurement, one line per field.
export function differences(kept,now) {
 const lines=[],say=(place,a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))lines.push(`${place}\n  was ${JSON.stringify(a)}\n  now ${JSON.stringify(b)}`)};
 for(const row of now.rows){
  const old=kept.rows.find(r=>r.history===row.history&&r.id===row.id),place=`${row.history} / ${row.id}`;
  if(!old){lines.push(`${place}: not in truth.json`);continue}
  for(const part of new Set([...Object.keys(old.new),...Object.keys(row.new)]))say(`${place}: ${part}`,old.new[part],row.new[part]);
  say(`${place}: the old service`,old.old,row.old);
 }
 for(const row of kept.rows)if(!now.rows.some(r=>r.history===row.history&&r.id===row.id))lines.push(`${row.history} / ${row.id}: no longer measured`);
 for(const part of ['wholeProject','brokenFile'])say(part,kept[part],now[part]);
 return lines;
}
