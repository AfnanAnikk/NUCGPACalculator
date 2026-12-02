import { neon } from "@neondatabase/serverless";

export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

/**
 * Returns a Neon serverless SQL tagged-template executor initialized lazily at request time.
 */
export function getDb() {
  const connectionString =
    process.env.DATABASE_URL || process.env.POSTGRES_URL || "";

  if (!connectionString) {
    throw new DatabaseConfigError(
      "Missing DATABASE_URL (or POSTGRES_URL) environment variable.",
    );
  }

  return neon(connectionString);
}
