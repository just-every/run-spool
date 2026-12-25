import { useRef, useState } from 'react';

export type InvitationResult = { status: string; delivery?: 'failed' | 'uncertain' | 'earlier'; inviteUrl?: string };

const another = 'If it does not arrive, choose Manage access → Remove member, then invite the address again.';
/** What is known about the email of an invitation that was just saved. */
export function invitationNotice(result: InvitationResult) {
  if (result.delivery === 'failed') return 'Invitation saved, but the email was not sent. Copy the link and send it yourself. It works once.';
  if (result.status === 'accepted') return 'Access saved. This person already has a sign-in, so no email was sent.';
  if (result.delivery === 'earlier') return `Invitation saved. No second email was sent, because the one from the earlier try may have arrived and its link still works. ${another}`;
  if (result.delivery === 'uncertain') return `Invitation saved. Your mail service did not confirm the email, so it may have arrived. ${another}`;
  return 'Invitation sent.';
}

export function InvitationLink({ link, email }: { link: string; email: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  return <div className="form-field"><label>Invitation link for {email}<input ref={input} readOnly value={link} onFocus={event => event.target.select()} /></label><button className="text-button" onClick={async () => {
    try { await navigator.clipboard.writeText(link); setNotice('Invitation link copied.'); }
    catch { input.current?.focus(); input.current?.select(); setNotice('Select and copy the invitation link.'); }
  }}>Copy link</button>{notice && <p role="status">{notice}</p>}</div>;
}
