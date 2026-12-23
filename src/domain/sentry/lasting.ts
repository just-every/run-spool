import { releaseFolder } from '../grouping-path.ts';

/** How an identity reads a file's path and the words of an error that came without a stack. */
export interface Reading { path: (path: string) => string; words: (text: string) => string }

/** As the SDK sent them: the identity up to 0.7.83. */
export const asSent: Reading = { path: path => path, words: text => text };

/** Without the name of a folder under releases/: the identity of 0.7.84. */
export const byRelease: Reading = { path: releaseFolder, words: text => text };

// Many deployments put each release into a folder of its own, also outside releases/: builds/3f9c2ab, deploys/v1.4.2.
// A folder there with a word for a name, or a version in another place (/v1/, /archive/2024/), is another program.
const buildFolder = /((?:^|[\\/])(?:releases?|builds?|deploys?|deployments?|revisions?)[\\/])(?:v?\d+(?:[._-]\d+)*|(?=[a-f]*\d)[0-9a-f]{7,40})(?=[\\/])/gi;
const revisionFolder = /([\\/])(?=[a-f]*\d)[0-9a-f]{40}(?=[\\/])/gi;

const uuid = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}';
// The first three alternatives name the fault, so they are found first and stay: quoted words, [23000], status 404.
const varying = new RegExp(`((["'\`])(?:(?!\\2).)*\\2|\\[[^\\]\\s]*\\]|\\b(?:code|status|error|errno|http|sqlstate)\\b\\W{0,3}\\d+\\b)`
 + `|\\b${uuid}\\b|\\b(?=[a-f]*\\d)(?=\\d*[a-f])[0-9a-f]{8,}\\b|(?<![\\w.-])\\d+(?:[.,:]\\d+)*(?![\\w-])`, 'gi');
// Three digits from 100 to 599 may be an HTTP status, which is the fault itself.
const status = /^[1-5]\d\d$/;

/** Without what changes from one release or one customer to the next. */
export const lasting: Reading = {
 path: path => releaseFolder(path).replace(buildFolder, '$1*').replace(revisionFolder, '$1*'),
 words: text => text.replace(varying, (found, named) => named || status.test(found) ? found : '*'),
};
