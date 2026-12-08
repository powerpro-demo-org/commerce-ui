// Template-agnostic, token-driven blocks for shopper emails (inline styles only: email clients take no stylesheets).
// Every email .tsx (here and in templates/<name>/emails/) starts with the pragma `/** @jsxRuntime automatic */`: commerce
// runs them through tsx, whose tsconfig never covers this package (in a deployed image it sits in node_modules), and
// without it esbuild compiles JSX to React.createElement with no React in scope.
export * from "./layout";
export * from "./samples";
export * from "./styles";
export * from "./text";
export * from "./types";
