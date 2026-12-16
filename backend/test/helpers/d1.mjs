// Minimal Cloudflare D1 adapter over Node's built-in `node:sqlite`.
//
// The backend Worker only uses `env.DB.prepare(sql).all()` against static SQL,
// but tests should exercise the same binding shape a real D1 database exposes:
//
//   db.prepare(sql)        -> D1PreparedStatement
//   stmt.bind(...values)   -> new D1PreparedStatement
//   stmt.first(column?)    -> Promise<row | value | null>
//   stmt.all()             -> Promise<{ results, success, meta }>
//   stmt.run()             -> Promise<{ results, success, meta }>
//   stmt.raw()             -> Promise<Array<Array<unknown>>>
//   db.batch(statements)   -> Promise<Array<result>>  (single transaction)
//   db.exec(sql)           -> Promise<{ count, duration }>
//
// Deliberate fidelity notes (a test double that is *more* permissive than the
// real thing hides production bugs):
//   * Only string | number (finite) | null | ArrayBuffer/TypedArray bind, just
//     like D1. Booleans, plain objects, `undefined` and BigInt throw
//     D1_TYPE_ERROR instead of being silently coerced.
//   * SQL NULL reads back as `null`, never `undefined`.
//   * Rows are plain objects, not null-prototype objects, so deepEqual works.
//   * `.run()` does not return `RETURNING` rows (D1 does); none of the project
//     SQL uses RETURNING.
//   * `db.batch()` wraps statements in BEGIN/COMMIT and rolls back on error.
//
// Only test code imports this file. Nothing here is deployed.

/** D1's error prefix, kept so tests can assert the same shape production uses. */
export class D1TypeError extends TypeError {
  constructor(message) {
    super(`D1_TYPE_ERROR: ${message}`);
    this.name = 'D1TypeError';
  }
}

function coerceValue(value) {
  if (value === null) return null;

  switch (typeof value) {
    case 'string':
      return value;
    case 'number':
      if (!Number.isFinite(value)) {
        throw new D1TypeError(`Type '${Number.isNaN(value) ? 'NaN' : String(value)}' not supported`);
      }
      return value;
    case 'boolean':
      throw new D1TypeError(`Type 'boolean' not supported for value '${value}'`);
    case 'undefined':
      throw new D1TypeError("Type 'undefined' not supported");
    case 'bigint':
      throw new D1TypeError(`Type 'bigint' not supported for value '${value}'`);
    case 'object':
      if (value instanceof ArrayBuffer) return new Uint8Array(value);
      if (ArrayBuffer.isView(value)) {
        return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      }
      throw new D1TypeError(`Type 'object' not supported`);
    default:
      throw new D1TypeError(`Type '${typeof value}' not supported`);
  }
}

function toPlainRow(row) {
  return row === undefined ? undefined : { ...row };
}

function toMeta({ changes = 0, lastInsertRowid = 0, rowsRead = 0 } = {}) {
  const lastRowId =
    typeof lastInsertRowid === 'bigint' ? Number(lastInsertRowid) : Number(lastInsertRowid ?? 0);
  const written = Number(changes ?? 0);
  return {
    duration: 0,
    size_after: 0,
    rows_read: rowsRead,
    rows_written: written,
    last_row_id: lastRowId,
    changed_db: written > 0,
    changes: written,
  };
}

export class D1PreparedStatement {
  #sqlite;
  #sql;
  #values;

  constructor(sqlite, sql, values = []) {
    this.#sqlite = sqlite;
    this.#sql = sql;
    this.#values = values;
  }

  /** Immutable bind, like D1's prepared statement. Values are validated eagerly. */
  bind(...values) {
    return new D1PreparedStatement(this.#sqlite, this.#sql, values.map(coerceValue));
  }

  #statement() {
    return this.#sqlite.prepare(this.#sql);
  }

  #allRows() {
    const statement = this.#statement();
    const rows = this.#values.length === 0 ? statement.all() : statement.all(...this.#values);
    return rows.map(toPlainRow);
  }

  #runStatement() {
    const statement = this.#statement();
    return this.#values.length === 0 ? statement.run() : statement.run(...this.#values);
  }

  async all() {
    const results = this.#allRows();
    return { results, success: true, meta: toMeta({ rowsRead: results.length }) };
  }

  async first(column) {
    // `first()` reads a single row; SQL is expected to be a SELECT.
    const rows = this.#allRows();
    const row = rows[0];
    if (row === undefined || row === null) return null;
    if (column === undefined) return row;
    return Object.hasOwn(row, column) ? row[column] : null;
  }

  async run() {
    const info = this.#runStatement();
    return {
      results: [],
      success: true,
      meta: toMeta({ changes: info.changes, lastInsertRowid: info.lastInsertRowid }),
    };
  }

  async raw({ columnNames = false } = {}) {
    const statement = this.#statement();
    const rows = (this.#values.length === 0 ? statement.all() : statement.all(...this.#values)).map(
      toPlainRow,
    );

    let names = [];
    if (typeof statement.columns === 'function') {
      names = statement.columns().map((column) => column.name);
    } else if (rows.length > 0) {
      names = Object.keys(rows[0]);
    }

    const values = rows.map((row) => names.map((name) => row[name] ?? null));
    return columnNames ? [names, ...values] : values;
  }
}

export class D1Database {
  /** @param {import('node:sqlite').DatabaseSync} sqlite */
  constructor(sqlite) {
    this.sqlite = sqlite;
  }

  prepare(sql) {
    if (typeof sql !== 'string' || sql.trim() === '') {
      throw new TypeError('D1 prepare() expects a non-empty SQL string');
    }
    return new D1PreparedStatement(this.sqlite, sql);
  }

  /** D1 runs an entire batch inside one implicit transaction. */
  async batch(statements) {
    if (!Array.isArray(statements)) {
      throw new TypeError('D1 batch() expects an array of prepared statements');
    }

    const results = [];
    this.sqlite.exec('BEGIN');
    try {
      for (const statement of statements) {
        results.push(await statement.run());
      }
      this.sqlite.exec('COMMIT');
    } catch (error) {
      try {
        this.sqlite.exec('ROLLBACK');
      } catch {
        // Ignore rollback failures: the original error is the useful one.
      }
      throw error;
    }
    return results;
  }

  async exec(sql) {
    if (typeof sql !== 'string') throw new TypeError('D1 exec() expects a SQL string');
    // node:sqlite executes every statement in the string, comments included.
    this.sqlite.exec(sql);
    // D1 returns a statement count; the Worker and migrations never read it.
    return { count: 0, duration: 0 };
  }
}
