export const editionSchemaMismatch = 'schema_mismatch:edition';

// SQLite includes the invalid path in its error. D1 can wrap that error in
// another message. Match the diagnostic itself, since echoed SQL can also
// contain the marker when a batch fails for a different reason.
const badPath = /^(?:D1_ERROR: )?bad JSON path: 'schema_mismatch:edition'(?:: SQLITE_ERROR)?$/;
export function racedEditionSchema(error) {
  for (let depth = 0; error && depth < 5; depth++, error = error.cause) {
    if (badPath.test(error.message)) return true;
  }
  return false;
}
