import { absentDist } from '../../domain/releases/build';

export const releaseLabel = (value?: string | null, prefix = '') => value?.trim() ? prefix + value : 'No release';
export const buildLabel = (value?: string | null, prefix = '') => value?.trim() && value !== absentDist ? prefix + value : 'No build supplied';
