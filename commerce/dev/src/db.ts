import knex from "knex";

/**
 * The local org's database, as the platform's own tools reach it (DB_URL in .env: copy it from the platform's .env).
 * The smokes and the demo generator write and read commerce's rows directly, like the platform's smokes do.
 */
export const db = knex({ client: "pg", connection: process.env.DB_URL, pool: { min: 0, max: 5 } });
