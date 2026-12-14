import { bindings, defineConfig } from "cf/config";

/**
 * Secret-like files were detected but not read or migrated: .env, .env.example. Only `secrets.required` entries are migrated.
 * @see https://developers.cloudflare.com/workers/configuration/secrets/
 */

export default defineConfig({
	worker: {
		name: "thewedding01",
		compatibilityDate: "2026-04-01",
		entrypoint: "worker/index.js",
		env: {
			DB: bindings.d1({
				name: "thewedding01-db",
				id: "6dac11cc-655c-4a3a-8c9e-af2369a405ad",
			}),
			ASSETS: bindings.assets(),
		},
	},
});
