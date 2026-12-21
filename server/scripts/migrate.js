"use strict";

const { getConfig } = require("../lib/config");
const { openDatabase } = require("../lib/db");

const config = getConfig();
const db = openDatabase(config.databasePath);
const migrations = db.prepare("SELECT version, applied_at FROM schema_migrations ORDER BY version").all();
console.log(`Database ready at: ${config.databasePath}`);
console.log("Applied migrations:", migrations);
db.close();
