import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { generateSaasOpenApiDocument } from "../lib/api-registry/openapi"

const outPath = resolve(process.cwd(), "docs/openapi/service-gen-saas.openapi.json")
mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, JSON.stringify(generateSaasOpenApiDocument(), null, 2))
console.log(`OpenAPI written to ${outPath}`)
