import { spawn } from "child_process";
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";

const databasePath = path.join(import.meta.dirname, "database.sqlite");

const QUERY_TIMEOUT_MS = 5000;

// The sqlite3 CLI stops reading a line at NUL, which would swallow the end marker.
const quote = (value) =>
  `'${String(value).replace(/\0/g, "").replace(/'/g, "''")}'`;

const where = (conditions) =>
  Object.entries(conditions)
    .map(([k, v]) => `${k} = ${quote(v)}`)
    .join(" AND ");

class SQLiteORM {
  constructor(dbPath = databasePath, { readOnly = false, pragmas = [] } = {}) {
    this.dbPath = dbPath;
    this.readOnly = readOnly;
    this.pragmas = pragmas;
    // Random per instance so stored text cannot contain the end-of-output marker.
    this.endMarker = `--END-${randomUUID()}--`;

    if (!fs.existsSync(this.dbPath)) {
      fs.closeSync(fs.openSync(this.dbPath, "w"));
    }

    this.start();
  }

  start() {
    const args = this.readOnly ? ["-readonly", this.dbPath] : [this.dbPath];
    const child = spawn("sqlite3", args, { stdio: ["pipe", "pipe", "inherit"] });
    this.process = child;
    this.queue = [];
    this.buffer = "";
    this.running = true;
    clearTimeout(this.timer);

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (data) => {
      if (child !== this.process) return;
      this.buffer += data;
      let endIndex;
      while ((endIndex = this.buffer.indexOf(this.endMarker)) !== -1) {
        const output = this.buffer.slice(0, endIndex).trim();
        this.buffer = this.buffer.slice(endIndex + this.endMarker.length);
        this.queue.shift()?.resolve(output);
        this.watchHead();
      }
    });

    child.on("exit", () => {
      if (child !== this.process) return;
      this.running = false;
      this.fail(new Error("Process not running."));
    });

    for (const pragma of this.pragmas) this.query(pragma).catch(console.error);
  }

  // Times only the query sqlite3 is working on, so a backlog of healthy ones is not cut off.
  watchHead() {
    clearTimeout(this.timer);
    if (this.queue.length) {
      this.timer = setTimeout(() => this.restart(), QUERY_TIMEOUT_MS);
    }
  }

  fail(error) {
    clearTimeout(this.timer);
    for (const { reject } of this.queue.splice(0)) reject(error);
  }

  // A query that never prints its end marker would block every later one.
  restart() {
    if (this.closing) return;
    const stuck = this.process;
    this.fail(new Error("Query timed out."));
    this.start();
    stuck.kill();
  }

  query(sql, mode = "list") {
    return new Promise((resolve, reject) => {
      if (!this.running || this.closing) {
        return reject(new Error("Process not running."));
      }
      this.queue.push({ resolve, reject });
      if (this.queue.length === 1) this.watchHead();
      this.process.stdin.write(`.mode ${mode}\n`);
      this.process.stdin.write(".separator |\n");
      this.process.stdin.write(sql.trim() + ";\n");
      this.process.stdin.write(`.print ${this.endMarker}\n`);
    });
  }

  // JSON output keeps "|" and newlines inside values from being read as column/row separators.
  async queryRows(sql) {
    const raw = await this.query(sql, "json");
    if (!raw) return [];
    return JSON.parse(raw).map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([k, v]) => [k, v === null ? "" : String(v)]),
      ),
    );
  }

  async createTable(tableName, columns) {
    const cols = Object.entries(columns)
      .map(([name, type]) => `${name} ${type}`)
      .join(", ");
    await this.query(`CREATE TABLE IF NOT EXISTS ${tableName} (${cols})`);
  }

  // Returns the new rowid, or NaN when the row was not written.
  async insertInto(tableName, row) {
    const keys = Object.keys(row);
    const values = keys
      .map((k) => {
        const value = row[k];
        if (value === null || value === undefined) return "NULL";
        if (typeof value === "number") return value;
        return quote(value);
      })
      .join(", ");
    const result = await this.query(
      `INSERT INTO ${tableName} (${keys.join(", ")}) VALUES (${values}) RETURNING rowid`,
    );
    return parseInt(result, 10);
  }

  async selectAll(tableName) {
    return this.queryRows(`SELECT * FROM ${tableName}`);
  }

  async selectWhere(tableName, conditions) {
    return this.queryRows(
      `SELECT * FROM ${tableName} WHERE ${where(conditions)}`,
    );
  }

  async deleteWhere(tableName, conditions) {
    await this.query(`DELETE FROM ${tableName} WHERE ${where(conditions)}`);
  }

  // Returns false when no row was changed.
  async updateWhere(tableName, values, conditions) {
    const setClause = Object.entries(values)
      .map(([k, v]) => `${k} = ${v === null ? "NULL" : quote(v)}`)
      .join(", ");
    const changed = await this.query(
      `UPDATE ${tableName} SET ${setClause} WHERE ${where(conditions)} RETURNING rowid`,
    );
    return changed !== "";
  }

  async getTableColumns(tableName) {
    const result = await this.query(`PRAGMA table_info(${tableName})`);
    return result
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => line.split("|")[1]); // Extract column names
  }

  async tableExists(tableName) {
    const result = await this.query(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='${tableName}'`,
    );
    return result.includes(tableName);
  }

  async isEmpty(tableName) {
    const result = await this.query(`SELECT COUNT(*) FROM ${tableName}`);
    return parseInt(result.split("\n")[0]) === 0;
  }

  parseResult(raw) {
    return raw
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => line.split("|"));
  }

  status() {
    return this.running ? "running" : "stopped";
  }

  close() {
    return new Promise((resolve) => {
      if (!this.running) return resolve();
      this.closing = true;
      this.process.stdin.end();
      this.process.on("close", () => {
        this.running = false;
        resolve();
      });
    });
  }
}

export { databasePath, quote };
export default SQLiteORM;
