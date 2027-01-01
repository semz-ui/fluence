import fs from "node:fs";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import convexPlugin from "@convex-dev/eslint-plugin";
import clerkNext from "@clerk/eslint-plugin/next"; // experimental, pinned exactly in package.json

/*
 * This file turns PLAN.md's principles into lint errors:
 *   §2.1  every Convex function goes through an auth-checking builder
 *   §3.2  Clean Architecture dependency rule (inner layers never import outer ones)
 *   §3.4  MVVM: Views never fetch data or read auth
 *   §8    features never import each other
 * Note: in flat config, a later block's `no-restricted-imports` REPLACES an earlier
 * one for the same file, so each block below lists every pattern that applies to it.
 */

// ── Pattern groups ───────────────────────────────────────────────────────────
const RAW_BUILDERS = [
  "query",
  "mutation",
  "action",
  "internalQuery",
  "internalMutation",
  "internalAction",
  "httpAction",
];

const rawConvexBuilders = {
  group: ["**/_generated/server"],
  importNames: RAW_BUILDERS,
  message:
    "Build Convex functions with publicQuery / authed* / admin* / internal* from convex/presentation/_builders.ts so the auth check can't be skipped.",
};

const frameworkImports = {
  group: ["convex", "convex/*", "convex-helpers", "convex-helpers/*", "**/_generated/*", "@clerk/*", "next", "next/*", "react"],
  message: "Inner layers must not depend on frameworks. Depend on a port in application/ports.ts instead.",
};

const outerLayers = (...layers) => ({
  group: layers.flatMap((l) => [`**/${l}`, `**/${l}/*`]),
  message: "Dependency rule: this layer may only import inner layers.",
});

const viewBans = {
  group: ["convex/react", "**/convex/_generated/*", "@/convex/*", "@clerk/nextjs", "@clerk/nextjs/*"],
  message: "Views are presentational: no data fetching or auth. Move this into the screen's ViewModel hook.",
};

const features = fs.existsSync("features")
  ? fs.readdirSync("features", { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
  : [];

const otherFeatures = (self) => ({
  group: features
    .filter((f) => f !== self)
    .flatMap((f) => [`@/features/${f}`, `@/features/${f}/*`, `**/features/${f}`, `**/features/${f}/*`, `../../${f}`, `../../${f}/*`, `../${f}`, `../${f}/*`]),
  message: "Features must not import each other. Move shared code to components/ or lib/.",
});

const restrict = (...patterns) => ["error", { patterns: patterns.filter((p) => p.group.length > 0) }];

// ── Config ───────────────────────────────────────────────────────────────────
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,

  // Type-aware rules (needed for no-floating-promises)
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
    },
  },

  // Convex best-practice rules (the plugin's "recommended" set, in flat-config form)
  {
    files: ["convex/**/*.ts"],
    plugins: { "@convex-dev": convexPlugin },
    rules: {
      "@convex-dev/no-old-registered-function-syntax": "error",
      "@convex-dev/require-args-validator": "error",
      "@convex-dev/explicit-table-ids": "error",
      "@convex-dev/no-filter-in-query": "error",
      "@convex-dev/no-collect-in-query": "warn",
      "@convex-dev/no-top-of-hour-crons": "warn",
      "@convex-dev/no-schema-import-cycle": "error",
      "@convex-dev/no-duplicate-indexes": "error",
      "@convex-dev/no-process-env": "error", // use the typed `env` from _generated/server
      "@convex-dev/no-time-or-random-in-queries": "error", // queries take `today` as an argument
      // Off: access control lives in the custom builders, which this rule can't see.
      "@convex-dev/require-access-control": "off",
    },
  },
  {
    // Convex's documented auth config reads the issuer from process.env at push time.
    files: ["convex/auth.config.ts"],
    rules: { "@convex-dev/no-process-env": "off" },
  },

  // Clerk: every page/layout/route/Server Function under app/(app) must call auth.protect()
  {
    files: ["**/*.ts", "**/*.tsx"],
    plugins: { "@clerk/next": clerkNext },
    rules: {
      "@clerk/next/require-auth-protection": [
        "error",
        {
          protected: ["**", "app/(app)/**"],
          public: ["app"], // landing page + root layout; app/(app)/** is more specific, so stays protected
        },
      ],
    },
  },

  // ── Clean Architecture layers (PLAN.md §3.2) ──
  {
    // Everywhere in convex/: no raw builders (except in _builders.ts)
    files: ["convex/**/*.ts"],
    ignores: ["convex/presentation/_builders.ts"],
    rules: { "no-restricted-imports": restrict(rawConvexBuilders) },
  },
  {
    // The only anonymous endpoint is tools.listPublic (PLAN.md §5). Anything else
    // public needs a deliberate change here, visible in review.
    files: ["convex/presentation/**/*.ts"],
    ignores: ["convex/presentation/_builders.ts", "convex/presentation/tools.ts"],
    rules: {
      "no-restricted-imports": restrict(rawConvexBuilders, {
        group: ["./_builders", "**/presentation/_builders"],
        importNames: ["publicQuery"],
        message: "publicQuery is only for tools.listPublic. Use authed*/admin* builders.",
      }),
    },
  },
  {
    files: ["convex/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": restrict(
        frameworkImports,
        outerLayers("application", "infrastructure", "presentation", "lib"),
      ),
    },
  },
  {
    files: ["convex/application/**/*.ts"],
    rules: {
      "no-restricted-imports": restrict(frameworkImports, outerLayers("infrastructure", "presentation", "lib")),
    },
  },
  {
    files: ["convex/infrastructure/**/*.ts"],
    rules: { "no-restricted-imports": restrict(rawConvexBuilders, outerLayers("presentation")) },
  },

  // ── MVVM + feature isolation (PLAN.md §3.4, §8) ──
  ...features.flatMap((f) => [
    {
      files: [`features/${f}/**/*.{ts,tsx}`],
      rules: { "no-restricted-imports": restrict(otherFeatures(f)) },
    },
    {
      files: [`features/${f}/views/**/*.tsx`],
      rules: { "no-restricted-imports": restrict(otherFeatures(f), viewBans) },
    },
  ]),

  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "convex/_generated/**",
    "research_notes/**",
    "reports/**",
  ]),
]);

export default eslintConfig;
