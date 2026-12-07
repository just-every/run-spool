export const qualificationTable = 'agent_door_receiver_qualifications';
export const projectQualificationRetention = {
 table: qualificationTable,
 reason: 'Receiver qualifications name the installation, deployment, owner and permitted operations. They stay with the installation when a project is erased.',
};
export const ownerQualificationRetention = {
 table: qualificationTable,
 reason: 'Erasure withdraws the owner’s receiver qualifications and clears their statements and authority. Each consumed random ID and its withdrawal time remain.',
};
export const qualificationArtifact = {
 table: qualificationTable,
 columns: ['id','business_id','installation_id','seed','scope','statement_json','withdrawn_at'],
 unrelated: projectQualificationRetention.reason,
};

export function redactOwnerQualifications(db, owner, at) {
 return db.prepare(`UPDATE ${qualificationTable}
  SET business_id='',installation_id='',seed='',scope='',statement_json='{}',withdrawn_at=coalesce(withdrawn_at,?)
  WHERE json_extract(statement_json,'$.native_owner_id')=?`).bind(at,owner);
}
