/**
 * A small stand-in for Cloudflare D1 on Node's built-in SQLite, close enough to test the site's own
 * queries: a batch is one transaction, and a statement with more than 100 values fails as it does on D1.
 */
import { DatabaseSync } from 'node:sqlite';

/**
 * When the tests run with the clock moved (TEST_NOW, support/register.mjs) or held still (holdClock,
 * support/clock.mjs), SQLite's datetime('now') follows it, as D1's clock and the Worker's agree on
 * Cloudflare. Without this a reply saved "today" would land on another day than the counts the site keeps
 * by the Worker's date.
 */
function followClock(sqlite) {
  const clock = globalThis[Symbol.for('test.clock')];
  if (!clock) return;
  const real = new DatabaseSync(':memory:');
  sqlite.function('datetime', { varargs: true, deterministic: false }, (...args) => {
    if (args[0] === 'now') args[0] = new Date(clock()).toISOString().replace('T', ' ').slice(0, 19);
    return real.prepare(`SELECT datetime(${args.map(() => '?').join(', ')}) AS v`).get(...args).v;
  });
}

const value = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v);

/** Pass the sqlite of another stand-in to open the same database again, the way a new Worker version would. */
export function fakeD1(shared) {
  const sqlite = shared ?? new DatabaseSync(':memory:');
  if (!shared) {
    sqlite.exec('PRAGMA foreign_keys = ON');
    followClock(sqlite);
  }
  const d1 = {
    /** Set to a regular expression to make the next batch holding a matching statement fail. */
    failBatchWith: null,
    sqlite,
    prepare(sql) {
      const make = (args) => ({
        sql, args,
        bind: (...more) => make(more.map(value)),
        exec() {
          if (args.length > 100) throw new Error('D1_ERROR: too many SQL variables');
          const st = sqlite.prepare(sql);
          if (/^\s*(SELECT|WITH)\b/i.test(sql) || /\bRETURNING\b/i.test(sql)) return { results: st.all(...args), meta: { changes: 0 } };
          const r = st.run(...args);
          return { results: [], meta: { changes: Number(r.changes) } };
        },
        async first(col) { const row = this.exec().results[0] ?? null; return col && row ? row[col] : row; },
        async all() { return this.exec(); },
        async run() { return this.exec(); },
      });
      return make([]);
    },
    async batch(stmts) {
      if (d1.failBatchWith && stmts.some((s) => d1.failBatchWith.test(s.sql))) {
        d1.failBatchWith = null;
        throw new Error('D1_ERROR: simulated outage');
      }
      sqlite.exec('BEGIN');
      try {
        const out = stmts.map((s) => s.exec());
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };
  return d1;
}
