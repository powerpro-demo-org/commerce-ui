import { defineConfig, loadEnv } from "vite";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import babel from "vite-plugin-babel";
import tsconfigPaths from "vite-tsconfig-paths";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../../");

const ReactCompilerConfig = {
	compilationMode: "annotation",
};

export default defineConfig(({ mode }) => {
	// Server-side settings for the SSR layer (WORKOS_ORG_DATA_URL: the org's public door) live in the
	// workspace-root .env. Only WORKOS_ORG_-prefixed keys are loaded, and never VITE_-prefixed ones, so
	// nothing here can reach the browser bundle (none of them is a secret either).
	Object.assign(process.env, loadEnv(mode, rootDir, "WORKOS_ORG_"));

	return {
		root: __dirname,
		cacheDir: "node_modules/.vite",
		server: {
			port: 4203,
			host: true,
			fs: { allow: [rootDir] },
		},
		plugins: [
			tailwindcss(),
			tsconfigPaths(),
			reactRouter(),
			babel({
				filter: /\.[jt]sx?$/,
				exclude: /node_modules\/(?!@commerce)/,
				babelConfig: {
					presets: ["@babel/preset-typescript"],
					plugins: [["babel-plugin-react-compiler", ReactCompilerConfig]],
				},
			}),
		],
		build: {
			outDir: "./dist",
			emptyOutDir: true,
		},
	};
});
