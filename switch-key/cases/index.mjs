// The examination paper WITH its answers. Never show this folder, or truth.json,
// to the dry run being examined: give it history/ and setup.json only.
import {grouping} from './grouping.mjs';
import {lifecycle} from './lifecycle.mjs';
import {ordinary} from './ordinary.mjs';
import {reach} from './reach.mjs';
import {volume} from './volume.mjs';

export const cases=[...grouping,...lifecycle,...volume,...reach,...ordinary];
