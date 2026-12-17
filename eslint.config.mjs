import js from "@eslint/js";
import tseslint from "typescript-eslint";
export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/.next/**", "**/out/**", "**/dist/**", "**/.expo/**", "**/.wrangler/**", "**/.turbo/**", "**/next-env.d.ts", "**/generated.ts", "apps/mobile/android/**", "apps/mobile/ios/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Expo config plugins are CommonJS files that Node loads at build time.
    files: ["apps/mobile/plugins/**/*.js"],
    languageOptions: { sourceType: "commonjs", globals: { require: "readonly", module: "writable", __dirname: "readonly", process: "readonly" } },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
);
