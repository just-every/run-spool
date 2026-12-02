// A private destination can follow the installation owner across the initial claim
// and verified email changes. This value cannot be entered as a mailbox in the UI.
export const ownerMailbox = 'installation-owner';
export const activeOwnerEmail = "(SELECT email FROM oa_operators WHERE role='owner' AND status='active')";
export const savedRecipient = `CASE WHEN d.recipient='${ownerMailbox}' THEN ${activeOwnerEmail} ELSE d.recipient END`;
