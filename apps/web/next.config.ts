import type { NextConfig } from "next";
const config: NextConfig = { output: "export", transpilePackages: ["@tripos/design-system", "@tripos/api-client", "@tripos/shared-types"] };
export default config;
