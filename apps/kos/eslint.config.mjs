import {defineConfig,globalIgnores} from 'eslint/config';
import next from 'eslint-config-next/core-web-vitals';
import typescript from 'eslint-config-next/typescript';
export default defineConfig([
 ...next,
 ...typescript.map(config=>({...config,files:['**/*.d.mts']})),
 globalIgnores(['.next/**','node_modules/**']),
]);
