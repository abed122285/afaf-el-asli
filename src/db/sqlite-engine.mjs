import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const WORKER_SCRIPT = join(__dirname, "sqlite_tx_worker.py");

export class DbTransactionError extends Error {
  constructor(code, message, statusCode = 400, details = {}) {
    super(message);
    this.name = "DbTransactionError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * Node.js bridge to the persistent SQLite 3.40 WAL transactional worker.
 * Every command executes in a real ACID BEGIN IMMEDIATE transaction on disk,
 * providing genuine cross-process & concurrent request isolation.
 */
export class SqliteTransactionalEngine {
  constructor({ dbPath }) {
    if (!dbPath) throw new Error("dbPath is required for SqliteTransactionalEngine");
    this.dbPath = dbPath;
  }

  run(command, payload = {}) {
    return new Promise((resolve, reject) => {
      const child = execFile(
        "python3",
        [WORKER_SCRIPT],
        { maxBuffer: 4 * 1024 * 1024 },
        (err, stdout, stderr) => {
          if (err) {
            return reject(new Error(`SQLite worker failed: ${stderr || err.message}`));
          }
          try {
            const parsed = JSON.parse(stdout);
            if (parsed && parsed.error) {
              return reject(
                new DbTransactionError(
                  parsed.error,
                  parsed.message || parsed.error,
                  parsed.statusCode || 400,
                  parsed,
                ),
              );
            }
            return resolve(parsed);
          } catch (parseErr) {
            return reject(new Error(`Invalid JSON from SQLite worker: ${parseErr.message}`));
          }
        },
      );
      child.stdin.end(JSON.stringify({ dbPath: this.dbPath, command, payload }));
    });
  }

  init() {
    return this.run("init");
  }
}
