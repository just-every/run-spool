import type { ImportDoorSource } from '../../modules/import-kit/src/door/types';
import type { ImportMapping, SourceBundle, SourceRecord } from '../../modules/import-kit/src/types';
import { canonicalJson, sha256 } from '../../modules/import-kit/src/provenance/identity';
import { parseBugsnagOrganization, mappingVersion } from './source';
import { bugsnagMapping, translateRecords } from './mapping';
import { nothingHeld, type Held } from '../sentry-import/release-order';
export function bugsnagImport(organization?:string,held:(records:readonly SourceRecord[])=>Promise<Held>=async()=>nothingHeld):ImportDoorSource {
 let mapping:ImportMapping|undefined;
 return {async parse(value,index){
  if(index!==0)throw new Error('One Bugsnag organization bundle required');
  const records=parseBugsnagOrganization(value);
  if(organization!==undefined&&(records[0].payload as any).organization.id!==organization)throw new Error('Bugsnag organization differs from import namespace');
  const bundle={records} as SourceBundle,translated=translateRecords(bundle);
  mapping=bugsnagMapping(bundle,'bugsnag:'+sha256(canonicalJson(value)),translated,await held([...translated.values()]));
  return records;
 },mapping:{version:mappingVersion,map(record){if(!mapping)throw new Error('Bugsnag bundle required');return mapping.map(record)}}};
}
