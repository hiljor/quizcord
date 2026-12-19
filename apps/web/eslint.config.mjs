import nextVitals from "eslint-config-next/core-web-vitals";
import base from "../../eslint.config.base.mjs";

// Base last, so the typescript-eslint parser handles TypeScript files.
const config = [...nextVitals, ...base];

export default config;
