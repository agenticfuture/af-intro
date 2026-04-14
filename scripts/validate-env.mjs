import fs from "node:fs";
import path from "node:path";

const envPath = path.resolve(process.cwd(), ".env.local");

if (!fs.existsSync(envPath)) {
  throw new Error(`Missing required env file: ${envPath}`);
}

const raw = fs.readFileSync(envPath, "utf8");
const lines = raw.split(/\r?\n/);

const env = new Map();
for (const line of lines) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const idx = trimmed.indexOf("=");
  if (idx <= 0) continue;
  const key = trimmed.slice(0, idx).trim();
  const value = trimmed.slice(idx + 1).trim();
  env.set(key, value);
}

const requiredKeys = [
  "AUTH_SECRET",
  "AUTH_KEYCLOAK_ID",
  "AUTH_KEYCLOAK_SECRET",
  "AUTH_KEYCLOAK_ISSUER",
  "SERVICE_GEN_BASE_API",
  "NEXT_PUBLIC_SERVICE_GEN_BASE_API",
];

const missing = requiredKeys.filter((key) => {
  const value = env.get(key);
  return !value || value.length === 0;
});

if (missing.length > 0) {
  throw new Error(`Missing required .env.local keys: ${missing.join(", ")}`);
}

for (const [key, value] of env.entries()) {
  if (/\$\{[^}]+\}/.test(value)) {
    throw new Error(
      `Unsupported interpolation in .env.local for ${key}: ${value}`
    );
  }
}

console.log("SaaS env validation passed.");
