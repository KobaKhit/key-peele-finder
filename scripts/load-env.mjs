/**
 * Load env from parent keypeele/.env (preferred) then local .env.
 * Scripts should import this once at the top.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PARENT_ENV = path.resolve(ROOT, "..", ".env");
const LOCAL_ENV = path.join(ROOT, ".env");

dotenv.config({ path: PARENT_ENV, quiet: true });
dotenv.config({ path: LOCAL_ENV, override: false, quiet: true });

export { ROOT, PARENT_ENV, LOCAL_ENV };
