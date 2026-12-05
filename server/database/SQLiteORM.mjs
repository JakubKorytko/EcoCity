import { spawn } from "child_process";
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";

const databasePath = path.join(import.meta.dirname, "database.sqlite");

class SQLiteORM {
  constructor(dbPath = databasePath) {
    this.dbPath = dbPath;
    this.running = false;
    this.queue = [];
    this.buffer = "";
    // Random per instance so stored text cannot contain the end-of-output marker.
    this.endMarker = `--END-${randomUUID()}--`;

    if (!fs.existsSync(this.dbPath)) {
      fs.closeSync(fs.openSync(this.dbPath, "w"));
    }

    this.process = spawn("sqlite3", [this.dbPath], {
      stdio: ["pipe", "pipe", "inherit"],
    });

    this.process.stdout.on("data", (data) => {
      this.buffer += data.toString();
      let endIndex;
      while ((endIndex = this.buffer.indexOf(this.endMarker)) !== -1) {
        const output = this.buffer.slice(0, endIndex).trim();
        this.buffer = this.buffer.slice(endIndex + this.endMarker.length);
        if (this.queue.length) {
          const { resolve } = this.queue.shift();
          resolve(output);
        }
      }
    });

    this.process.on("exit", () => {
      this.running = false;
    });

    this.running = true;
  }

  query(sql, mode = "list") {
    return new Promise((resolve, reject) => {
      if (!this.running) return reject(new Error("Process not running."));
      this.queue.push({ resolve, reject });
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

  async insertInto(tableName, row) {
    const keys = Object.keys(row);
    const values = keys
      .map((k) => {
        const value = row[k];
        if (value === null || value === undefined) return "NULL";
        if (typeof value === "number") return value;
        return `'${String(value).replace(/'/g, "''")}'`;
      })
      .join(", ");
    const columns = keys.join(", ");
    const result = await this.query(
      `INSERT INTO ${tableName} (${columns}) VALUES (${values}); SELECT last_insert_rowid()`,
    );
    return parseInt(result, 10);
  }

  async selectAll(tableName) {
    return this.queryRows(`SELECT * FROM ${tableName}`);
  }

  async selectWhere(tableName, conditions) {
    const whereClause = Object.entries(conditions)
      .map(([k, v]) => `${k} = '${String(v).replace(/'/g, "''")}'`)
      .join(" AND ");
    return this.queryRows(`SELECT * FROM ${tableName} WHERE ${whereClause}`);
  }

  async deleteWhere(tableName, conditions) {
    const whereClause = Object.entries(conditions)
      .map(([k, v]) => `${k} = '${String(v).replace(/'/g, "''")}'`)
      .join(" AND ");
    await this.query(`DELETE FROM ${tableName} WHERE ${whereClause}`);
  }

  async updateWhere(tableName, values, conditions) {
    const quote = (v) => `'${String(v).replace(/'/g, "''")}'`;
    const setClause = Object.entries(values)
      .map(([k, v]) => `${k} = ${quote(v)}`)
      .join(", ");
    const whereClause = Object.entries(conditions)
      .map(([k, v]) => `${k} = ${quote(v)}`)
      .join(" AND ");
    await this.query(
      `UPDATE ${tableName} SET ${setClause} WHERE ${whereClause}`,
    );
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
      this.process.stdin.end();
      this.process.on("close", () => {
        this.running = false;
        resolve();
      });
    });
  }
}

export { databasePath };
export default SQLiteORM;
