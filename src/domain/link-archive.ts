// The optional identity link (Base dependencies, migrations 0020-0024) adds two
// archived tables: the installation's sector and its link, which an export marks
// as needing re-link. Archives made before them restore with both empty.
export const linkArchiveTables = ['rer_dependency_installation', 'rer_dependency_link'];
export const linkMigrations = ['0020_dependencies.sql', '0021_dependency_approval.sql', '0022_dependency_setup.sql', '0023_idp_owner.sql', '0024_identity_providers.sql'];
export const emptyLinkTables = () => Object.fromEntries(linkArchiveTables.map(table => [table, [] as any[]]));

export const sealedKeysMigration = '0122_dependency_keys_sealed.sql';
export const dependencyInstallTable = 'rer_dependency_installation';
export const oldDependencyColumns = {keys_sealed:0,key_ids:'[]'};

// The old descriptor is fixed by migration 0020. Source rows gain only the
// nonsecret defaults of 0122 after the complete archive inventory matches.
export function beforeSealedKeys(table:any,manifest:any) {
 if(table.name!==dependencyInstallTable || manifest.migrations?.includes(sealedKeysMigration))return table;
 const archived=manifest.tables.find((entry:any)=>entry.name===dependencyInstallTable);
 if(!archived || archived.columns.some((column:any)=>column.name==='keys_sealed'))return table;
 return {...table,sql:'CREATE TABLE rer_dependency_installation (\n singleton INTEGER PRIMARY KEY CHECK(singleton=1), sector_id TEXT NOT NULL UNIQUE\n)',
  columns:table.columns.filter((column:any)=>!Object.hasOwn(oldDependencyColumns,column.name))};
}
