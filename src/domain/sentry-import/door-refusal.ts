import { DoorError } from '../../modules/import-kit/src/door/protocol.ts';

/** A door refusal as Base's door handler answers it: the code and, when the
 * refusal carries them, the details a client follows (for example `remaining`
 * on `import_lineage_verification_pending`, which a client retries until done). */
export const doorRefusal=(error:DoorError)=>({error:error.code,...error.details?{details:error.details}:{}});
