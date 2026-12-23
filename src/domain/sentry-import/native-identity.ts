import { sha256 } from '../../modules/import-kit/src/provenance/identity.ts';

export const nativeProject=(organization:string,slug:string,vendor='sentry')=>`${vendor}-${sha256(JSON.stringify([organization,slug])).slice(0,32)}`;
/** Projects whose imported issues recognise their own live errors. */
export const keepsKnownErrors=(project:string)=>/^(?:sentry|bugsnag)-/.test(project);
export const nativeIssue=(organization:string,slug:string,id:string,vendor='sentry')=>sha256(JSON.stringify([vendor,organization,slug,id]));
