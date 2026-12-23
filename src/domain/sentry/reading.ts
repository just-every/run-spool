import { releaseFolder } from '../grouping-path.ts';

/** How an identity reads the path of a file. */
export interface Reading { path: (path: string) => string }

/** As the SDK sent it: the identity up to 0.7.83. */
export const asSent: Reading = { path: path => path };

/** Without the name of a release folder: the identity of 0.7.84. */
export const byRelease: Reading = { path: releaseFolder };
