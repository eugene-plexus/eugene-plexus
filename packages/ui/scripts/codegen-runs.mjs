// Generate TypeScript types for the run-operations protocol from contracts/openapi/.
import { writeFileSync } from "node:fs";
import openapiTS, { astToString } from "openapi-typescript";

const input = new URL("../../../contracts/openapi/run-operations.json", import.meta.url);
const output = new URL("../src/generated/run-operations.ts", import.meta.url);
writeFileSync(output, astToString(await openapiTS(input)));
