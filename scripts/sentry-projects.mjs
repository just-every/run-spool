import { isDeepStrictEqual } from 'node:util';
import { sentryRelease } from '../src/domain/releases/identity.ts';
import { sentryDistBuild } from '../src/domain/releases/build.ts';
import { refuse, checkProject, fields, issueFields, eventFields } from './sentry-history-fields.mjs';

const rows = collection => collection.pages.flatMap(page => page.response);
const collection = (kind, project, response) => ({kind, project, pages:[{cursor:null,nextCursor:null,response}]});
const text = (value, field) => {
  if (typeof value !== 'string' || !value || value.trim() !== value || value.length > 200 ||
      value === '[removed]' || /[\x00-\x1f]/.test(value)) refuse('invalid ' + field);
  return value;
};
const instant = value => {
  if (typeof value !== 'string' || !(Date.parse(value) >= 0)) refuse('invalid timestamp');
  return value;
};
function unique(records, key) {
  const result = new Map();
  for (const record of records) {
    const id = text(record?.[key], key);
    if (result.has(id) && !isDeepStrictEqual(result.get(id), record)) refuse('conflicting ' + key);
    result.set(id, record);
  }
  return result;
}

// The endpoint uses slugs. The operator chooses only IDs from the complete
// organization inventory. Never resolve names or match an ID as a slug.
export function projectIndex(bundle) {
  const projects = bundle.collections.find(c => c.kind === 'projects');
  if (!projects) refuse('missing project inventory');
  const byId = unique(rows(projects), 'id');
  const bySlug = unique(byId.values(), 'slug');
  const {id, slug, region} = bundle.organization;
  text(id, 'organization ID');
  if (!['us','de','self-hosted'].includes(region)) refuse('unknown region');
  for (const key of [slug, ...bySlug.keys()]) {
    if (!/^[a-z0-9][a-z0-9_-]{0,199}$/.test(key)) refuse('invalid organization or project slug');
  }
  for (const c of bundle.collections) {
    if (['issues','events'].includes(c.kind) && !bySlug.has(c.project)) refuse('unlisted project in history');
  }
  for (const p of byId.values()) {
    if (p.organization && (p.organization.id !== undefined && p.organization.id !== id ||
        p.organization.slug !== undefined && p.organization.slug !== slug)) refuse('project organization mismatch');
  }
  const list = [...byId.values()].map(({id,slug,name}) => ({id,slug,name:text(name,'project name')}));
  return {byId, bySlug, list};
}

function history(project, collections, requireRelease) {
  const {slug} = project;
  const input = kind => collections.filter(c => c.kind === kind && c.project === slug).flatMap(rows);
  const issues = unique(input('issues'), 'id');
  const events = unique(input('events'), 'eventID');
  if (!issues.size) refuse('no issues for project ID ' + project.id);
  const issueRows = [], eventRows = [], builds = new Map();
  for (const row of issues.values()) {
    const issue = issueFields(row,project);
    if (typeof issue.title !== 'string' || !issue.title.trim() || issue.title.length > 65536 ||
        !['unresolved','resolved','ignored'].includes(issue.status) ||
        Date.parse(instant(issue.firstSeen)) > Date.parse(instant(issue.lastSeen))) refuse('invalid issue in ' + slug);
    for (const key of ['firstRelease','release','lastRelease']) {
      if (row[key] != null) issue[key] = requireRelease(row[key],project);
    }
    issueRows.push(issue);
  }
  for (const row of events.values()) {
    if (!issues.has(row.groupID)) refuse('missing issue in event project');
    const event = eventFields(row,project);
    instant(event.dateCreated ?? event.dateReceived);
    const build = sentryDistBuild(event.dist);
    for (const tag of event.tags ?? []) {
      if (tag.key === 'release' && tag.value !== (row.release?.version ?? row.release)) refuse('event release tag mismatch');
    }
    if (row.release != null) {
      event.release = requireRelease(row.release,project);
      const version = event.release.version ?? event.release;
      if (builds.has(version) && builds.get(version) !== build) refuse('multiple distributions for one project release');
      builds.set(version,build);
    }
    eventRows.push(event);
  }
  return [collection('issues',slug,issueRows), ...eventRows.length ? [collection('events',slug,eventRows)] : []];
}

/** Build a fresh v1 export. No mixed page, inventory hash, cursor, roster,
 * viewer or free-form omission enters the bundle, including split parts. */
export function projectHistory(bundle, ids) {
  const {byId,bySlug,list} = projectIndex(bundle);
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) refuse('choose distinct project IDs');
  for (const id of ids) if (!byId.has(id)) refuse('unknown project ID');
  const selected = list.filter(p => ids.includes(p.id));
  const projects = selected.map(({id}) => {
    const row = byId.get(id);
    checkProject(row,row);
    instant(row.dateCreated);
    return fields(row,['id','slug','name','dateCreated','platform']);
  });
  const releases = bundle.collections.find(c => c.kind === 'releases');
  if (!releases) refuse('missing release collection');
  const versions = unique(rows(releases),'version');
  const needed = new Map();
  function requireRelease(ref,project) {
    const {slug} = project;
    const version = typeof ref === 'string' ? ref : ref?.version;
    const release = versions.get(version);
    if (!release || !/^[a-zA-Z0-9._:@+-]{1,200}$/.test(version) || !sentryRelease(version).name) refuse('missing or invalid release for ' + slug);
    checkProject(release,project,{release:true});
    if (typeof ref === 'object') {
      checkProject(ref,project,{release:true});
      if (ref.id !== undefined && ref.id !== release.id) refuse('conflicting release ID');
    }
    if (!needed.has(version)) {
      if (!Array.isArray(release.projects)) refuse('missing release membership');
      const members = new Set();
      for (const link of release.projects) {
        const project = bySlug.get(link?.slug);
        if (!project || (link.id !== undefined && link.id !== project.id)) refuse('unknown or conflicting release member');
        members.add(project.slug);
      }
      needed.set(version,{members,uses:new Set()});
    }
    const {members,uses} = needed.get(version);
    if (ref.projects !== undefined && (!Array.isArray(ref.projects) ||
        !ref.projects.some(p => p?.slug === slug) || ref.projects.some(p =>
          !members.has(p?.slug) || (p.id !== undefined && p.id !== bySlug.get(p.slug).id)))) {
      refuse('conflicting embedded release membership');
    }
    if (!members.has(slug)) refuse('release does not belong to ' + slug);
    uses.add(slug);
    return typeof ref === 'string' ? version : {version};
  }
  const details = projects.flatMap(project => history(project,bundle.collections,requireRelease));
  const parents = [];
  for (const [version,release] of versions) {
    if (!needed.has(version)) continue;
    const projects = [...needed.get(version).uses].map(slug => ({slug}));
    parents.push({version,dateCreated:instant(release.dateCreated),projects});
  }
  const {id,slug,region} = bundle.organization;
  const start = instant(bundle.window?.start), end = instant(bundle.window?.end);
  if (Date.parse(start) > Date.parse(end)) refuse('invalid window');
  return {format:bundle.format,version:bundle.version,organization:{id,slug,region},window:{start,end},
    omissions:['Selected project history only. Includes referenced releases and omits other collections and unmapped fields.'],
    collections:[collection('projects',null,projects),collection('releases',null,parents),...details]};
}
