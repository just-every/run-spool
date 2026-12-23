import branding from '../../branding.json';
import { SHARED_COMMIT_MARK } from './retention';
import type { AlertKind } from './types';
export const events:Record<AlertKind,string> = {new_issue:'spool.issue.new',regression:'spool.issue.regressed',reactivation:'spool.issue.reactivated',spike:'spool.issue.spike',metric:'spool.metric.changed'};
export function publicOrigin(value?:string):string|null {
 if (!value) return null;
 try { const u=new URL(value); return u.protocol==='https:' && u.origin===value && !u.username && !u.password ? u.origin : null; } catch { return null; }
}
export function issueLink(origin:string|null,project:string,issue:string) {
 return origin ? `${origin}/projects/${encodeURIComponent(project)}/issues/${encodeURIComponent(issue)}` : null;
}
export const line = (value: string) => value.replace(/[\x00-\x1f\x7f]/g, ' ');
export function mailMessage(id:string,body:string,projectName:string,from:string,to:string|string[],provider?:string) {
 const alert=JSON.parse(body),resolution=alert.resolution,shared=resolution&&('author' in resolution||'message' in resolution);
 // Ruby puts the source line under the message; the first line is the error.
 const title = line(String(alert.title).trim().split('\n')[0]).slice(0, 160);
 const happened = ({regression:'resolved error is back',spike:'many errors in a short time'} as Record<string,string>)[alert.kind] ?? alert.kind.replaceAll('_', ' ');
 // A phone shows the start of a subject: the project's name and what went wrong come before the short ID.
 const about = `${branding.name} ${happened} in ${line(projectName)}: ${title}`;
 let subject = alert.shortId ? `${about} (${alert.shortId})` : about;
 // The managed relay limits the entire subject. The short ID stays in the body if it cannot fit whole.
 if (provider === 'rer' && subject.length > 200) subject = about.slice(0, 200).replace(/[\uD800-\uDBFF]$/, '');
 return {deliveryId:id,from,to:Array.isArray(to)?to:[to],subject,
  text:`${alert.title}\n${alert.shortId?`Short ID: ${alert.shortId}\n`:''}Project: ${projectName}\n${alert.issueId?`Issue: ${alert.issueId}\n`:''}Observed: ${alert.occurredAt}\n${alert.metric ? `${alert.metric.reason}; ${alert.metric.from} → ${alert.metric.to}; window: ${alert.window.start} – ${alert.window.end}\n` : alert.window ? `Accepted occurrences: ${alert.window.count}; threshold: ${alert.window.threshold}; window: ${alert.window.start} – ${alert.window.end}\n${alert.window.refused ? `Refused in the same window: ${alert.window.refused} errors of this project. They are not kept.\n` : ''}` : `Release: ${alert.release.name}\n`}${resolution?`Resolved in release ${resolution.release} by commit ${resolution.commit}\n${resolution.citation?`Citation: ${resolution.citation}\n`:''}`:''}${alert.issueUrl ?? ''}\n\nSpool removes the private details it recognizes before it keeps an error.${shared?`${SHARED_COMMIT_MARK}Author: ${resolution.author?[resolution.author.name,resolution.author.email&&`<${resolution.author.email}>`].filter(Boolean).join(' '):'not recorded'}\nMessage: ${String(resolution.message??'not recorded').split('\n')[0].slice(0,300)}`:''}`};
}
