import js from "@eslint/js";
import tseslint from "typescript-eslint";

/** Shared lint rules for the TypeScript packages. The web app extends this with Next.js rules. */
export default tseslint.config(
  { ignores: ["**/dist/**", "**/.next/**", "**/node_modules/**", "**/next-env.d.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
);
