import path from "path";
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const config = {
    development: {
        client: "sqlite3",
        connection: {
            filename: path.join(__dirname, "../../aqarat.sqlite"),
        },
        useNullAsDefault: true,
        migrations: {
            directory: "../../migrations",
            extension: "ts",
        },
        seeds: {
            directory: "../../seeds",
            extension: "ts",
        },
        pool: {
            afterCreate: (conn, cb) => {
                conn.run("PRAGMA foreign_keys = ON", cb);
            },
        },
    },
};
export default config;
