export type Cell = null | string | number | { blob: string };
export type Row = Record<string, Cell>;
export interface Column { name: string; type: string; notnull: number; pk: number; generated?: 'virtual'|'stored' }
export interface Table { name: string; sql: string; columns: Column[]; dependencies: string[]; count: number; rowidAlias: string|null }
export interface SchemaObject { name: string; type: 'index'|'view'|'trigger'; table: string; sql: string }
export interface ObjectDescriptor { bucket: string; key: string; size: number; sha256: string; httpMetadata: Omit<R2HTTPMetadata,'cacheExpiry'> & {cacheExpiry?:string}; customMetadata: Record<string,string> }
export interface PayloadDescriptor { name: string; size: number; sha256: string }
export interface Manifest {
  kind: 'manifest'; format: 'runeditrun-portability'; version: 2; product: string; exportedAt: string; sourceIdentity: string;
  schema: string; tables: Table[]; objects: ObjectDescriptor[]; payloads: PayloadDescriptor[];
  /** Complete behavioral object definitions; absent from older table-only archives. */
  schemaObjects?: SchemaObject[];
  installationSealColumns?: {table:string;column:string}[];
  excludedTables: string[]; excludedColumns: Record<string,string[]>; requiredConfiguration: string[]; partCount: number; epoch: number; journal: string[];
  /** Applied product migrations; absent from archives made before additive restore. */
  migrations?: string[];
  /** Hash-bound application order from RER Platform or the local core and owner ledgers. */
  migrationLedger?: {origin:'rer_migrations'|'d1_migrations';entries:{name:string;sha256:string}[]};
}
export type Item = {kind:'row';table:string;index:number;row:Row;rowid?:number} | {kind:'object';bucket:string;key:string;offset:number;data:string} | {kind:'payload';name:string;offset:number;data:string};
export interface Part {kind:'part';index:number;items:Item[];sha256:string}
export interface Closing {kind:'closing';partCount:number;contentHash:string;archiveHash:string}
/** `records` re-reads the complete verified later archive. With it an older archive restores without the people erased since; without it that archive is refused. */
export interface LaterJournal {sourceIdentity:string;epoch:number;journal:string[];records?:()=>AsyncIterable<Manifest|Part|Closing>}
/** Records left out of a restore for people erased after the archive was made, and rows restored in the form the erasure left. */
export interface LeftOut {tables:{name:string;records:number}[];files:number;anonymous:number}
export interface Staged {
  db: D1Database; tables: Record<string,string>; manifest: Manifest;
  read(table:string): Promise<Record<string,unknown>[]>;
}
export function editionSchemaIdentity(db:D1Database):Promise<string>;
export interface ArchivePolicy {
  /** Reviewed live edition DDL, including tables excluded from the archive. */
  editionSchema?: string;
  /** The destination edition’s deploy declaration. An empty list explicitly declares no sealed columns. */
  installationSeals?: {table:string;id:string;column:string;domain:string}[];
  product: string; excludeTables?: string[]; includeTables?: string[]; derivedTables?: string[];
  secretColumns?: Record<string,string[]>; exportRow?: (table:string,row:Row)=>Row;
  /** Nonempty finite safe-value sets for writable non-key columns; requires importRow. */
  importSafety?: Record<string,Record<string,Cell[]>>;
  /** Pure, synchronous, deterministic and idempotent; called only for importSafety tables before validateStaged. */
  importRow?: (table:string,row:Row)=>Row;
  replaceableTables?: string[]; requiredConfiguration?: string[]; validateStaged?: (staged:Staged)=>boolean|void|Promise<boolean|void>;
  /** The seed enforces fresh destination approval for restored staff on every admission path. */
  restoredStaffAdmission?: 'seed';
  acceptedSchemas?: Record<string,{upgradeRow:(table:string,row:Row)=>Row}>;
  buckets?: Record<string,{prefix?:string;objectReferences?:{table:string;keyColumn:string}}>;
  extraPayloads?: Record<string,{produce:()=>Uint8Array|ReadableStream<Uint8Array>|Promise<Uint8Array|ReadableStream<Uint8Array>>;consume:(source:ReadableStream<Uint8Array>,descriptor:PayloadDescriptor)=>void|Promise<void>}>;
  partBytes?: number;
}
/** Actual changed rows grouped by table, column and safe replacement value; never original values. */
export interface SafetyChange {table:string;column:string;value:Cell;rows:number}
export interface SchemaUnverifiedReceipt {reason:string;sourceIdentity:string;exportedAt:string;acknowledgedAt:string;archiveHash:string}
export interface Status {schemaUnverified?:SchemaUnverifiedReceipt;id:string;kind:'export'|'import';phase:'building'|'staging'|'applying'|'complete'|'aborted';completed:number;total:number|null;/** Import only: inactivity deadline and whether it has passed. */abortableAt?:string|null;stale?:boolean;/** Export only: bytes of the parts built so far. */bytes?:number;contentHash:string|null;requiredConfiguration?:string[];bridged?:Bridge;/** Platform bookkeeping ignored in an older archive. */skippedTables?:string[];/** Durable summary of bounded import normalization. */safetyChanges?:SafetyChange[];/** Import only: restored operators that need a new invite before they can sign in. */heldStaff?:number;leftOut?:LeftOut;/** No source or destination column inventory was available for the transferred rows. */installationKeyInventoryUnknown?:true;/** Rows with an unrecognized or different key tag, or all restored values when the destination has no verified key ID. */installationKeyReopen?:InstallationKeyReopen[]}
export interface InstallationKeyReopen {table:string;column:string;verifiedKeyId:string|null;rows:number;untagged:number;keyIds:Record<string,number>}
/** Later additive migrations an older archive was restored across. */
export interface Bridge {fromSchema:string;toSchema:string;migrations:string[];tables:string[];columns:Record<string,string[]>;/** Later backfills of tables the archive lacks, replayed at finalize in this order; rows is null until the apply commits. */replayed?:{migration:string;statement:number;table:string;rows:number|null}[]}
/** A runner's replay of the destination's applied migrations: the archive schema identity after a chosen set, and each migration's statements. */
export interface MigrationReplay {names:string[];/** Seed-declared data-only Platform entries without migration files. */dataOnly?:string[];/** Names generated by the seed's deployment specification for this file. */aliases?(name:string):string[]|undefined;statements(name:string):string[];/** The migration file's SHA-256 hex, where the runner read the file. */sha256?(name:string):string|undefined;schemaAfter(names:string[],options?:{tablesOnly?:boolean;legacyExcludedObjects?:boolean}):Promise<string>}
/** Export job creation only; no record data, object keys or file paths. */
export interface ExportEvent {id:string;/** Opaque caller id; the direct/CLI sentinel is normalized to null. */actor:string|null;scope:'installation'}
export interface PortabilityOptions {
  /** Node checkout root for automatic legacy evidence; defaults to cwd. */
  migrationRoot?:string;
  db:D1Database;buckets?:Record<string,R2Bucket>;policy:ArchivePolicy;migrations?:()=>Promise<MigrationReplay>;
  /** Runtime-owned history for databases with separate owner migration ledgers. */
  migrationHistory?:()=>Promise<{table:string;entries:{name:string;sha256?:string}[];owners?:boolean}|undefined>;
  /** Seed-owned audit SQL, appended to the snapshot/job batch. Throwing or SQL failure refuses creation. */
  onExport?:(event:ExportEvent)=>[sql:string,args:unknown[]][];
}
export interface Portability {
  exports: {create(actor?:string,options?:{signal?:AbortSignal}):Promise<string>;advance(id:string,options?:{expectedPart?:number;maxParts?:number;signal?:AbortSignal}):Promise<Status>;status(id:string):Promise<Status>;download(id:string):Promise<ReadableStream<Uint8Array>>;abort(id:string):Promise<Status>};
  imports: {active(actor?:string):Promise<Status|null>;/** ledgers: the rows of each migration ledger table an old archive carries, as read from it; they place it in the destination's history and must equal its parts. */create(manifest:Manifest,actor?:string,options?:{/** The later archive finalize will receive: admits an archive older than erasures it covers. */later?:LaterJournal;ledgers?:Record<string,Row[]>;acknowledgeUnverifiedSchemaObjects?:boolean}):Promise<string>;uploadPart(id:string,index:number,part:Part):Promise<Status>;finalize(id:string,options:{archiveHash:string;contentHash?:string;laterJournal?:LaterJournal}):Promise<Status>;status(id:string):Promise<Status>;abort(id:string):Promise<Status>;/** Aborts the import left staged by a crashed restore and returns its id; call only as the destination's sole operator. */abortAbandoned():Promise<string|null>};
  status(id:string):Promise<Status>;actor(id:string):Promise<string>;
  /** Read once and passed to every `erasureStatements` of one batch. */
  sourceIdentity():Promise<string>;
  erasureStatements(table:string,primaryKey:Record<string,Cell>,source?:string):Promise<D1PreparedStatement[]>;
  redactionStatements():Promise<D1PreparedStatement[]>;
  invalidateTransfersStatements():Promise<D1PreparedStatement[]>;
}
export function createPortability(options:PortabilityOptions):Promise<Portability>;
export interface HandlerOptions extends Omit<PortabilityOptions,'onExport'> {
  appOrigin:string;basePath?:string;maxBodyBytes?:number;
  authorize:(request:Request,context:{operation:'export'|'import'|'unknown';jobId:string|null})=>string|null|Promise<string|null>;
}
export function createPortabilityHandler(options:HandlerOptions):Promise<(request:Request)=>Promise<Response|null>>;
export function archiveLines(source:ReadableStream<Uint8Array>,maxLineBytes:number):AsyncGenerator<string>;
export function readArchive(source:ReadableStream<Uint8Array>,options?:{maxLineBytes?:number;partBytes?:number}):AsyncGenerator<Manifest|Part|Closing>;
export function makePart(index:number,items:Item[]):Promise<Part>;
export function canonicalJson(value:unknown):string;
export function sha256(value:string|Uint8Array):Promise<string>;
export const MAX_LINE_BYTES:number;
/** Default exclusions (exact names, or prefixes ending in `%`); identity tables may be included. */
export const excludedTables:readonly string[];
/** True when no archive under this policy carries `table`. */
export function excludedTable(table:string,policy?:Pick<ArchivePolicy,'excludeTables'|'includeTables'>):boolean;
export const MAX_PART_BYTES:number;
export class PortabilityError extends Error {code:string;status:number;jobId?:string;abortableAt?:string|null;constructor(code:string,status?:number)}
