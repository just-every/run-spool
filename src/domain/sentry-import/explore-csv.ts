import { CsvIntake } from '../../modules/import-kit/src/door/intake/csv.ts';
import type { Json } from '../../modules/import-kit/src/types.ts';
import { importFormat, issueTitle } from './source.ts';

const required = ['id', 'issue', 'project', 'timestamp', 'title'];
const columns = [...required, 'environment', 'release', 'level'];
const maxBytes = 2 * 1024 * 1024;
const limits = { maxBytes, maxRecordBytes: maxBytes, maxRecords: 1000 };

type EventRow = {
  eventID: string; groupID: string; dateCreated: string; title: string; entries: Json[];
  environment: string; release?: string; level?: string;
};

function csvTimestamp(value: string): string {
  // An explicit offset makes replay independent of the importing computer's time zone.
  const parts = /^(\d{4}-\d\d-\d\d)[T ]([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  const time = Date.parse(value.replace(' ', 'T'));
  if (!parts || !Number.isFinite(time) || time < 0 ||
      new Date(parts[1] + 'T00:00:00Z').toJSON()?.slice(0, 10) !== parts[1]) {
    throw new Error('Explore CSV requires a valid timestamp with a time zone');
  }
  return new Date(time).toISOString();
}

function collection(kind: string, project: string | null, response: Json[]) {
  return { kind, project, pages: [{ cursor: null, nextCursor: null, response }] };
}

function compare(left: string, right: string) {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Decode the UTF-8 bytes strictly before calling. Only the selected Errors columns
 * enter the projection. The original artifact remains the supplied CSV bytes. */
export function parseSentryExploreCsv(text: string, org: string): Json {
  if (org.length > 200 || !/^(?!\d+$)[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(org)) {
    throw new Error('Explore CSV requires a Sentry organization slug');
  }
  if (text.length > maxBytes || new TextEncoder().encode(text).length > maxBytes) throw new Error('Explore CSV exceeds the import byte limit');
  if (/[\uD800-\uDFFF]/u.test(text)) throw new Error('Invalid Explore CSV encoding');
  text = text.replace(/^\uFEFF/, '');
  // Every supported header is a single ASCII token. Check before projection so
  // an accidental user, request or custom tag column cannot enter raw custody.
  const header = /^[^\r\n]{1,128}(?=[\r\n]|$)/.exec(text)?.[0];
  const names = header?.split(',').map(name => name.replace(/^"([a-z]+)"$/, '$1')) ?? [];
  if (names.some(name => !columns.includes(name)) || !required.every(name => names.includes(name))) {
    throw new Error('Export Errors with id, issue, project, timestamp and title. Optional columns are environment, release and level.');
  }

  const projects = new Map<string, Map<string, EventRow>>();
  const parser = new CsvIntake(columns, limits);
  function add(record: string) {
    const row: Record<string, string> = JSON.parse(record);
    const project = row.project;
    if (project.length > 160 || !/^(?!\d+$)[a-z0-9_-]+$/.test(project)) throw new Error('Invalid Explore CSV project slug');
    // Discover emits group.qualified_short_id (project slug in capitals, then base32).
    const prefix = project.toUpperCase() + '-';
    if (!row.issue.startsWith(prefix) || !/^[0-9A-HJKMNP-TV-Z]{1,13}$/.test(row.issue.slice(prefix.length))) {
      throw new Error('Explore CSV issue must be a short ID in its project');
    }
    if (!/^[0-9a-f]{32}$/i.test(row.id)) throw new Error('Invalid Explore CSV event ID');
    // Sentry configures Python's CSV writer with a backslash escape character.
    const title = row.title.replaceAll('\\\\', '\\');
    issueTitle(title);
    const event: EventRow = {
      eventID: row.id.toLowerCase(), groupID: row.issue, dateCreated: csvTimestamp(row.timestamp),
      title, entries: [], environment: row.environment || 'unknown',
    };
    if (row.release) event.release = row.release.replaceAll('\\\\', '\\');
    if (row.level) event.level = row.level;
    let events = projects.get(project);
    if (!events) projects.set(project, events = new Map());
    if (events.has(event.eventID)) throw new Error('Repeated Explore CSV event ID in the same project');
    events.set(event.eventID, event);
  }
  for (const char of text) {
    const record = parser.push(char);
    if (record !== undefined) add(record);
  }
  const last = parser.finish();
  if (last !== undefined) add(last);
  if (!projects.size) throw new Error('Explore CSV contains no error events');

  const projectRows: Json[] = [];
  const collections = [collection('projects', null, projectRows), collection('releases', null, [])];
  let start = '', end = '';
  for (const slug of [...projects.keys()].sort()) {
    const events = [...projects.get(slug)!.values()].sort((a, b) =>
      compare(a.dateCreated, b.dateCreated) || compare(a.eventID, b.eventID));
    const first = events[0].dateCreated, last = events[events.length - 1].dateCreated;
    if (!start || first < start) start = first;
    if (last > end) end = last;
    projectRows.push({ id: slug, slug, name: slug, dateCreated: first });
    const issues = new Map<string, { id: string; shortId: string; title: string; status: string; firstSeen: string; lastSeen: string }>();
    for (const event of events) {
      const id = event.groupID, issue = issues.get(id);
      if (issue) {
        issue.lastSeen = event.dateCreated;
        issue.title = event.title;
      } else {
        issues.set(id, { id, shortId: id, title: event.title, status: 'unresolved', firstSeen: event.dateCreated, lastSeen: event.dateCreated });
      }
    }
    collections.push(collection('issues', slug, [...issues.values()]), collection('events', slug, events));
  }

  return {
    format: importFormat, version: 1, organization: { id: org, slug: org, region: 'unknown' },
    window: { start, end }, collections,
    omissions: [
      'Sentry Explore Errors CSV contains the individual events returned by the selected query. Counts and first/last times describe those rows only. The recorded window is the span of observed timestamps.',
      'The organization slug comes from the import namespace. Numeric organization and project IDs, data region, project names and creation times are unavailable. Project names use slugs and project dates use the earliest exported event.',
      'Issues use their project-qualified short IDs and latest exported titles. Sentry triage state, lifetime counts, assignees and user counts are unavailable. Imported issues start open.',
      'Events carry titles as messages. The export omits stack frames, source coordinates, breadcrumbs and full event details. Missing environments are labelled unknown. Missing levels use the native message default.',
      'Release values are event labels. Release definitions, build metadata, organization settings, members, teams, credentials, ownership and alert rules are outside this export.',
    ],
  };
}
