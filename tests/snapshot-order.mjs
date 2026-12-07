// Existing tables use rowid order. Enrollment is a WITHOUT ROWID table whose
// immutable primary key orders its active and permanently withdrawn records.
export const snapshotOrder = name => name === 'agent_door_receiver_qualifications' ? 'id' : 'rowid';
