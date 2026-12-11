// Usage: npm run gen:script
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSchemaSource } from './schema-source';

const target = fileURLToPath(new URL('../apps-script/Schema.gs', import.meta.url));
writeFileSync(target, buildSchemaSource(), 'utf8');
console.log('Wrote', target);
