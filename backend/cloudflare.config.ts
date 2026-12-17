import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.mjs" with { type: "cf-worker" };

export default defineConfig({
	accountId: "7cbcb8ee97d3bb4f4e67960b039bbaf5",
	worker: {
		name: "vihar-hub-api",
		compatibilityDate: "2026-12-08",
        compatibilityFlags: ["nodejs_compat"],
		entrypoint,
		env: {
			DB: bindings.d1({ id: "5948b054-6884-44ed-a9fe-e81b45b03f31" }),
		},
	},
});
