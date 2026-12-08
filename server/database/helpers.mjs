import dbData from "./mockData.mjs";

const tablesStructure = {
  roles: {
    name: "TEXT PRIMARY KEY",
    description: "TEXT",
    permissions: "TEXT",
  },

  users: {
    id: "INTEGER PRIMARY KEY",
    email: "TEXT UNIQUE",
    password: "TEXT",
    role: "TEXT DEFAULT 'user'",
    recoveryHash: "TEXT",
    securityHash: "TEXT",
    "FOREIGN KEY(role)": "REFERENCES roles(name)",
  },

  userDetails: {
    id: "INTEGER PRIMARY KEY",
    name: "TEXT",
    avatar: "TEXT",
    "FOREIGN KEY(id)": "REFERENCES users(id)",
  },

  geoLocations: {
    id: "INTEGER PRIMARY KEY",
    latitude: "REAL",
    longitude: "REAL",
    city: "TEXT",
  },

  reports: {
    id: "INTEGER PRIMARY KEY",
    title: "TEXT",
    description: "TEXT",
    status: "TEXT",
    createdAt: "INTEGER",
    updatedAt: "INTEGER",
    authorId: "INTEGER",
    geoLocationId: "INTEGER",
    image: "TEXT",
    "FOREIGN KEY(authorId)": "REFERENCES users(id)",
    "FOREIGN KEY(geoLocationId)": "REFERENCES geoLocations(id)",
  },

  statusHistory: {
    id: "INTEGER PRIMARY KEY",
    reportId: "INTEGER",
    status: "TEXT",
    changedBy: "INTEGER",
    changedAt: "INTEGER",
    "FOREIGN KEY(reportId)": "REFERENCES reports(id)",
    "FOREIGN KEY(changedBy)": "REFERENCES users(id)",
  },

  activeSessions: {
    token: "TEXT PRIMARY KEY",
    userId: "INTEGER",
    email: "TEXT",
    createdAt: "INTEGER",
    expiresAt: "INTEGER",
    "FOREIGN KEY(userId)": "REFERENCES users(id)",
  },

  comments: {
    id: "INTEGER PRIMARY KEY",
    reportId: "INTEGER",
    authorId: "INTEGER",
    content: "TEXT",
    createdAt: "INTEGER",
    updatedAt: "INTEGER",
    "FOREIGN KEY(reportId)": "REFERENCES reports(id)",
    "FOREIGN KEY(authorId)": "REFERENCES users(id)",
  },
};

// CREATE TABLE IF NOT EXISTS leaves an existing table without newly declared columns.
async function addMissingColumns(db, tableName, structure) {
  const columns = await db.getTableColumns(tableName);
  for (const [name, type] of Object.entries(structure)) {
    if (name.startsWith("FOREIGN KEY") || columns.includes(name)) continue;
    await db.query(`ALTER TABLE ${tableName} ADD COLUMN ${name} ${type}`);
  }
}

async function setupSchema(db) {
  await db.query("PRAGMA foreign_keys = ON");

  for (const [tableName, structure] of Object.entries(tablesStructure)) {
    await db.createTable(tableName, structure);
    await addMissingColumns(db, tableName, structure);
  }
}

async function tableIsEmpty(db, tableName) {
  const rows = await db.query(`SELECT COUNT(*) FROM ${tableName}`);
  return parseInt(rows.split("\n")[0]) === 0;
}

// Only a fresh database is seeded, so rows deleted by users stay deleted.
async function mockData(db) {
  if (!(await tableIsEmpty(db, "users"))) return;

  // The declaration order of the tables satisfies their foreign keys.
  for (const table of Object.keys(tablesStructure)) {
    for (const item of dbData[table]) {
      await db.insertInto(table, item);
    }
  }
}

export { setupSchema, mockData, tableIsEmpty };
