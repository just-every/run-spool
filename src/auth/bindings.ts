import { demoEnvironment } from '../demo/environment';
export type Bindings = {
 ASSETS?: Fetcher;
 DB: D1Database; AUTH_ORIGIN: string; OWNER_EMAIL: string; SESSION_SECRET: string;
 SPOOL_AGENT_POLICY?: string; OWNER_NAME?: string; WORKSPACE_NAME?: string; FIRST_PROJECT_ID?: string; FIRST_PROJECT_NAME?: string; FIRST_PROJECT_INGEST_SHA256?: string; FIRST_PROJECT_WEBSITE?: string;
 FIRST_PROJECT_RELEASE?: string; FIRST_PROJECT_BUILD?: string;
 INSTALLATION_KEY?: string; INSTALLATION_KEY_PREVIOUS?: string;
 SETUP_TOKEN?: string; AUTH_LOCAL?: string; RER_DEMO?: string;
 // The optional Auth install this app links to (rer-setup.json IDENTITY_PROVIDER); empty keeps email links only.
 IDENTITY_PROVIDER?: string; MAIL_PROVIDER?: string; MAIL_RECIPIENTS?: string; MAIL_FROM?: string;
 MAIL_API_KEY?: string; MAIL_ACCOUNT_ID?: string; MAIL_RELAY_URL?: string; RER_DEV_ORIGIN?: string;
 // Local runtimes only: the checkout's key gate and dev identity switch. Deploy refuses both.
 RER_DEV_KEY?: string; RER_DEV_IDENTITY?: string; RER_INSTALLATION_ID?: string; RER_MANAGEMENT_ORIGIN?: string;
 // The owner's GitHub App connection for fix branches (src/domain/fixes/connection.ts); absent means awaiting connection.
 GITHUB_CONNECTION?: string;
 // Deployment-owned Sentry account binding and read token for verified historical imports.
 SPOOL_SENTRY_READ_SOURCE?: string; SPOOL_SENTRY_READ_TOKEN?: string;
 // `off` closes imports from the linked Business and its agents, whatever the owner chose.
 RER_IMPORT_DOOR?: string;
 RER_BUSINESS_TRUST?: string; RER_OWNER_CLAIM_ISSUER?: string; RER_OWNER_CLAIM_INSTALLATION_ID?: string; RER_OWNER_CLAIM_APP_ORIGIN?: string; RER_OWNER_CLAIM_PUBLIC_KEYS?: string;
 RER_AGENT_INSTALLER_KEYS?: string; SPOOL_INSTALLER_PROJECT_ID?: string;
 RER_DEPLOY_SOURCE?: string; RER_DEPLOY_FINGERPRINT?: string; RER_DEPLOY_VERSION?: string; RER_VERSION?: { id: string };
};
export function runtimeBindings(env: Bindings): Bindings {
 return demoEnvironment(env.AUTH_LOCAL === 'true' && env.RER_DEV_ORIGIN ? { ...env, AUTH_ORIGIN: env.RER_DEV_ORIGIN } : env);
}
