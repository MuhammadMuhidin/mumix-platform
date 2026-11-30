import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";
export default defineConfig([
  ...next,
  ...ts,
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    rules: {
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "MemberExpression[property.name=/^\\$(queryRawUnsafe|executeRawUnsafe)$/]",
          message: "Gunakan SQL terparameterisasi.",
        },
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "Render teks melalui escaping React.",
        },
        {
          selector: "MemberExpression[property.name='innerHTML']",
          message: "Gunakan API DOM yang melakukan escaping.",
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "src/generated/**",
    "test-results/**",
    "next-env.d.ts",
  ]),
]);
