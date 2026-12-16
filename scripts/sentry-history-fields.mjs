export const refuse = reason => { throw new Error('Sentry project selection refused: ' + reason); };

// Check explicit ownership wherever a projected value comes from. Only release
// membership has a separate join against the organization project inventory.
export function checkProject(row, project, {release = false} = {}) {
  for (const key of Object.keys(row)) {
    const field = key.replaceAll('_','').toLowerCase();
    if (field === 'projectid' && row[key] !== project.id) refuse('project ID mismatch');
    if (field === 'projectslug' && row[key] !== project.slug) refuse('project slug mismatch');
    if (field === 'project') {
      const ref = row[key];
      if (!ref || typeof ref !== 'object' || (ref.id === undefined && ref.slug === undefined) ||
          (ref.id !== undefined && ref.id !== project.id) || (ref.slug !== undefined && ref.slug !== project.slug)) {
        refuse('project reference mismatch');
      }
    }
    if (['projects','projectids','projectslugs'].includes(field) && !(release && key === 'projects')) {
      refuse('ambiguous project membership');
    }
  }
}

// Only carry fields used by history. In particular, provider release objects
// embedded in a detail can themselves contain the full list of projects.
export function fields(row, names) {
  return Object.fromEntries(names.filter(name => Object.hasOwn(row,name)).map(name => {
    const value = row[name];
    if (value !== null && typeof value === 'object') refuse('invalid ' + name);
    return [name,value];
  }));
}

// A detail inherits its enclosing project, never another record's scope.
// Check the container as well as the scalar leaves we actually copy from it.
function detail(row, project, names) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) refuse('invalid history detail');
  checkProject(row,project);
  if (['eventID','groupID','shortId'].some(key => Object.hasOwn(row,key))) {
    refuse('unexpected record in history detail');
  }
  if (names) return fields(row,names);
}

export function issueFields(row, project) {
  checkProject(row,project);
  const issue = fields(row,['id','shortId','title','status','firstSeen','lastSeen','count','userCount']);
  if (['user','team'].includes(row.assignedTo?.type)) issue.assignedTo = detail(row.assignedTo,project,['type','name']);
  return issue;
}

function exceptionDetail(value, project) {
  const result = detail(value,project,['type','value']);
  const key = value.stacktrace == null ? 'rawStacktrace' : 'stacktrace';
  const stack = value[key];
  if (stack?.frames != null) {
    detail(stack,project);
    if (!Array.isArray(stack.frames)) refuse('invalid stack frames');
    result[key] = {frames:stack.frames.map(frame =>
      detail(frame,project,['filename','absPath','lineNo','colNo','function']))};
    // apiEvent uses the presence of the other stack to distinguish a
    // symbolicated location from one received directly from the SDK.
    if (key === 'stacktrace' && value.rawStacktrace) result.rawStacktrace = {};
  }
  return result;
}

function breadcrumb(value, project) {
  const result = detail(value,project,['type','category','level','timestamp','message']);
  // Arbitrary data keys and nested values can be whole records in their own
  // right. Keep just scalar HTTP and navigation diagnostics.
  if (value.data && typeof value.data === 'object' && !Array.isArray(value.data)) {
    const data = detail(value.data,project,['method','url','status_code','duration_ms','from','to']);
    if (Object.keys(data).length) result.data = data;
  }
  return result;
}

// Match src/domain/sentry-import/event.ts before the bundle is hashed or split.
export function eventFields(row, project) {
  checkProject(row,project);
  const event = fields(row,['eventID','groupID','platform','title','dist','environment','dateCreated','dateReceived','level']);
  if (Array.isArray(row.tags)) event.tags = row.tags.map(tag => detail(tag,project,['key','value']));
  if (!Array.isArray(row.entries)) refuse('missing event entries');
  const entryData = type => {
    const entry = row.entries.find(item => item?.type === type);
    if (!entry) return;
    detail(entry,project);
    if (entry.data != null) detail(entry.data,project);
    return entry.data;
  };
  event.entries = [];
  const exceptions = entryData('exception')?.values;
  if (Array.isArray(exceptions) && exceptions.length) {
    const last = exceptionDetail(exceptions.at(-1),project);
    event.entries.push({type:'exception',data:{values:[last]}});
  } else {
    const message = entryData('message');
    const key = ['formatted','message'].find(k => typeof message?.[k] === 'string' && message[k].trim());
    if (key) event.entries.push({type:'message',data:{[key]:message[key]}});
    else if (typeof row.message === 'string') event.message = row.message;
  }
  const crumbs = entryData('breadcrumbs')?.values;
  if (Array.isArray(crumbs)) event.entries.push({type:'breadcrumbs',data:{values:crumbs.map(c => breadcrumb(c,project))}});
  return event;
}
