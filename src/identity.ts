import type { EditionIdentity } from './base/identity';
import branding, { seedName } from './branding';
import site from '../deploy-site.json';

export const identity: EditionIdentity = {
 product: seedName, deployment: branding.name,
 purpose: '{deployment} catches your JavaScript errors and, with your source maps, points to the exact line in your own source.',
 tagline: `${branding.name} catches your JavaScript errors and, with your source maps, points to the exact line in your own source.`,
 signInPath: '/sign-in', runSite: `https://${site.domain}`, installedHome: 'lobby', accentColor: branding.primaryColor,
 theme: '/rer-theme.css', mark: '/theme/spool-mark.svg', band: '/brand/band.svg', fonts: '/fonts/fonts.css',
};
