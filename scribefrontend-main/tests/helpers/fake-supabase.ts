/**
 * Minimal in-memory stand-in for the Supabase/PostgREST query builder used by route handlers.
 * Implements the filters the app uses (eq, neq, in, is, gte, ilike) with real semantics so tests can
 * prove tenant filters and compare-and-swap updates. It is NOT a substitute for live RLS tests.
 */

type Row = Record<string, unknown>
let stampCounter = 0
type Filter = (row: Row) => boolean

export class FakeDb {
  tables: Record<string, Row[]> = {}
  /** Optional per-table hook to simulate constraint/trigger errors on update. */
  onUpdate?: (table: string, before: Row, patch: Row) => { code?: string; message: string } | null
  /** Optional per-table hook to simulate insert errors. */
  onInsert?: (table: string, row: Row) => { code?: string; message: string } | null

  constructor(seed: Record<string, Row[]> = {}) {
    for (const [k, v] of Object.entries(seed)) this.tables[k] = v.map((r) => ({ ...r }))
  }

  table(name: string) {
    if (!this.tables[name]) this.tables[name] = []
    return this.tables[name]
  }

  from(name: string) {
    return new Query(this, name)
  }

  client() {
    return { from: (name: string) => this.from(name) } as unknown as never
  }
}

class Query implements PromiseLike<{ data: unknown; error: unknown; count?: number }> {
  private filters: Filter[] = []
  private op: 'select' | 'update' | 'insert' | 'delete' = 'select'
  private patch: Row | null = null
  private rows: Row[] | null = null
  private returning = false
  private singleMode: 'one' | 'maybe' | null = null
  private orderBy: { col: string; asc: boolean } | null = null
  private limitN: number | null = null

  constructor(private db: FakeDb, private name: string) {}

  select(_cols?: string) {
    if (this.op === 'select') this.op = 'select'
    else this.returning = true
    return this
  }
  insert(rows: Row | Row[]) {
    this.op = 'insert'
    this.rows = Array.isArray(rows) ? rows : [rows]
    return this
  }
  update(patch: Row) {
    this.op = 'update'
    this.patch = patch
    return this
  }
  upsert(row: Row) {
    this.op = 'insert'
    this.rows = [row]
    return this
  }
  delete() {
    this.op = 'delete'
    return this
  }
  eq(col: string, value: unknown) {
    this.filters.push((r) => r[col] === value)
    return this
  }
  neq(col: string, value: unknown) {
    this.filters.push((r) => r[col] !== value)
    return this
  }
  in(col: string, values: unknown[]) {
    this.filters.push((r) => values.includes(r[col]))
    return this
  }
  is(col: string, value: unknown) {
    this.filters.push((r) => (value === null ? r[col] === null || r[col] === undefined : r[col] === value))
    return this
  }
  gte(col: string, value: string) {
    this.filters.push((r) => String(r[col] ?? '') >= value)
    return this
  }
  ilike(col: string, value: string) {
    this.filters.push((r) => String(r[col] ?? '').toLowerCase() === value.toLowerCase())
    return this
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy = { col, asc: opts?.ascending !== false }
    return this
  }
  limit(n: number) {
    this.limitN = n
    return this
  }
  maybeSingle() {
    this.singleMode = 'maybe'
    return this
  }
  singleRow() {
    this.singleMode = 'one'
    return this
  }

  private matching(): Row[] {
    let rows = this.db.table(this.name).filter((r) => this.filters.every((f) => f(r)))
    if (this.orderBy) {
      const { col, asc } = this.orderBy
      rows = [...rows].sort((a, b) => (String(a[col]) < String(b[col]) ? (asc ? -1 : 1) : String(a[col]) > String(b[col]) ? (asc ? 1 : -1) : 0))
    }
    if (this.limitN !== null) rows = rows.slice(0, this.limitN)
    return rows
  }

  private shape(rows: Row[]) {
    if (this.singleMode === 'maybe') return { data: rows[0] ? { ...rows[0] } : null, error: null }
    if (this.singleMode === 'one') return rows[0] ? { data: { ...rows[0] }, error: null } : { data: null, error: { message: 'no rows' } }
    return { data: rows.map((r) => ({ ...r })), error: null }
  }

  private execute() {
    if (this.op === 'select') return this.shape(this.matching())
    if (this.op === 'insert') {
      const inserted: Row[] = []
      for (const row of this.rows ?? []) {
        const err = this.db.onInsert?.(this.name, row)
        if (err) return { data: null, error: err }
        // Mirror column defaults the schema provides (id, created_at).
        const withId = { id: row.id ?? `${this.name}-${this.db.table(this.name).length + 1}`, created_at: new Date().toISOString(), ...row }
        this.db.table(this.name).push(withId)
        inserted.push(withId)
      }
      return this.returning || this.singleMode ? this.shape(inserted) : { data: null, error: null }
    }
    if (this.op === 'update') {
      const targets = this.matching()
      for (const row of targets) {
        const err = this.db.onUpdate?.(this.name, row, this.patch ?? {})
        if (err) return { data: null, error: err }
      }
      const stamp = new Date(Date.now() + ++stampCounter * 1000).toISOString()
      for (const row of targets) Object.assign(row, this.patch, 'updated_at' in row ? { updated_at: stamp } : {})
      return this.returning || this.singleMode ? this.shape(targets) : { data: null, error: null }
    }
    const table = this.db.table(this.name)
    const keep = table.filter((r) => !this.filters.every((f) => f(r)))
    this.db.tables[this.name] = keep
    return { data: null, error: null }
  }

  then<T1 = { data: unknown; error: unknown }, T2 = never>(
    onfulfilled?: ((value: { data: unknown; error: unknown }) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((reason: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected)
  }
}

/** PostgREST `.single()` is a method name clash with our flag; expose it with the real name. */
Object.defineProperty(Query.prototype, 'single', {
  value: function (this: Query) {
    return (this as unknown as { singleRow: () => Query }).singleRow()
  },
  writable: true,
})
