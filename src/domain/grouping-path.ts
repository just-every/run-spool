const bundleSuffix=/(^|\/)([^/]+?)(?:[.-]([a-fA-F0-9]{8,64})|-([A-Za-z0-9_-]{8}))(\.(?:m?js|cjs))$/;
/** Deploy tools keep each release in its own folder (…/releases/20270104/lib/app.rb).
 * The folder's name says when it was released, not which error it is. */
export const releaseFolder=(file:string)=>file.replace(/\/releases\/[^/]+\//,'/releases/[release]/');
/** Normalize recognized content-hash suffixes only in grouping input. */
export function bundleFile(file:string):string {
 return file.replace(bundleSuffix,(matched,directory,entry,hex,encoded,extension)=>hex||/[^a-z]/.test(encoded)?`${directory}${entry}-[hash]${extension}`:matched);
}
