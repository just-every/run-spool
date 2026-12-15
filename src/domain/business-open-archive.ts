// Grant rows never travel. Their index and three triggers still participate in
// the schema identity, including the delete trigger on the existing owner table.
export const businessOpenMigrations = ['0132_business_open.sql', '0133_business_open_erasure.sql'] as const;
type SchemaObject = { name: string; table: string; type: string };
type Inventory = { migrations?: string[]; schemaObjects?: SchemaObject[]; excludedTables?: string[] };

function grantObject(object: SchemaObject) {
 return (object.type === 'index' && object.table === 'oa_business_opens' && object.name === 'oa_business_opens_operator')
  || (object.type === 'trigger' && object.table === 'oa_operators' && object.name === 'oa_forget_business_opens');
}

function erasureObject(object: SchemaObject) {
 return object.type === 'trigger' && object.table === 'oa_business_opens'
  && (object.name === 'spool_owner_erasure_business_opens_insert' || object.name === 'spool_owner_erasure_business_opens_update');
}

// Select one of the three historical inventories on the destination side only.
// Without a ledger, any evidence of a step requires its complete object set.
export function beforeBusinessOpenObjects<T extends SchemaObject>(objects: T[], manifest: Inventory) {
 const [grants, erasure] = businessOpenMigrations;
 const guarded = manifest.migrations?.includes(erasure) ?? manifest.schemaObjects?.some(erasureObject);
 const installed = guarded || (manifest.migrations?.includes(grants)
  ?? (manifest.excludedTables?.includes('oa_business_opens') || manifest.schemaObjects?.some(grantObject)));
 return objects.filter(object => (installed || !grantObject(object)) && (guarded || !erasureObject(object)));
}
