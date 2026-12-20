// Writes docs/openapi.json from the route table in src/lib/openapi.ts. Usage: npm run openapi
import { writeFileSync } from "node:fs";
import { buildOpenApi } from "../src/lib/openapi.ts";

writeFileSync("docs/openapi.json", `${JSON.stringify(buildOpenApi(), null, 2)}\n`);
console.log("docs/openapi.json written");
