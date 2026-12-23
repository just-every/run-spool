// Existing tables use rowid order. Enrollments and standing approvals are WITHOUT ROWID
// tables whose immutable primary key orders their active and permanently withdrawn records.
export const snapshotOrder = name => ['agent_door_receiver_qualifications','agent_door_standing_approvals'].includes(name) ? 'id' : 'rowid';
