import { issueLink } from '../alerts/payload';

type Row = Record<string, any>;

/** An agent quotes an issue to a person, so every read that names one also
 * gives the address that opens it on this installation. */
export function withIssueLinks(origin: string, route: string, project: unknown, result: any) {
 const link = (id: string | null) => id ? issueLink(origin,String(project),id) : null;
 const issue = (row: Row) => ({...row, url: link(row.id)});
 const naming = (key: string) => (row: Row) => ({...row, issue_url: link(row[key])});
 switch (route) {
 case 'issue': return issue(result);
 case 'issues': return result.map(issue);
 case 'issue-search': return {...result, rows: result.rows.map(issue)};
 case 'issue-export': return result.rows ? {...result, rows: result.rows.map(issue)} : result;
 case 'occurrence-export': return {...result, issues: result.issues.map(issue)};
 case 'packet': case 'occurrence': return {...result, issue: issue(result.issue)};
 case 'affected-users': return result.issues ? {...result, issues: result.issues.map(issue)} : result;
 case 'occurrences': return {...result, rows: result.rows.map(naming('issue'))};
 case 'feedback-reports': return {...result, rows: result.rows.map(naming('issueId'))};
 case 'notifications': return result.map(naming('issue'));
 default: return result;
 }
}
