type Row = Record<string, any>;

/** The packet in the order an agent uses it: the issue, its newest event with
 * mapped source, one line for each other event, then what is known about
 * releases, fixes and missing evidence. Every value keeps its packet path. */
export function packetSummary(packet: Row) {
 const [newest, ...others] = packet.events as Row[];
 return {
  version: packet.version, detail: 'summary', project: packet.project, trust: packet.trust,
  issue: packet.issue, ...(packet.shortIdRequest ? {shortIdRequest: packet.shortIdRequest} : {}),
  events: newest ? [latest(newest), ...others.map(line)] : [],
  availableEvents: packet.bounds.availableEvents,
  affectedUsers: packet.affectedUsers, releaseHistory: packet.releaseHistory, deployments: packet.deployments,
  commits: packet.commits, repairs: packet.repairs, verification: packet.verification,
  // Gaps of the other events come with their evidence, in the full packet.
  gaps: packet.gaps.filter((gap: Row) => !gap.event || gap.event === newest?.id),
  more: 'Pass detail full for the evidence of every event listed here. Use spool.occurrences.list to reach older events.',
 };
}
// The admission lookup repeats the current one unless a map arrived late, which gaps names.
const latest = ({originalGrouping: _original, atAdmission: _admission, ...event}: Row) => event;
const line = ({id, received, reportedAt, release, build, environment, event}: Row) =>
 ({id, received, reportedAt, release, build, environment, event: {type: event.type, message: event.message}});
