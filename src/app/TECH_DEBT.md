# Tech debt

Found during the 2026-07 restructure. Two things worth fixing, one PR:

| #   | Problem                                                              | Fix                                                                                                                                                                                          |
| --- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | ~~11 circular import cycles~~ (fixed)                                | Shared types/constants live in leaf files; imports go one way                                                                                                                                |
| 2   | `searchReducer.ts` is 683 lines, mixes axios client + thunks + state | Extract HTTP code into separate files in `src/app/store/`, keep only state in the reducer. Done so far: `ogcClient.ts` (axios client, retry helpers) and `downloadApi.ts` (download thunks). |

## 1. Circular imports (done)

Broken by moving shared types/constants into leaf modules:

- `datasetEnums.ts` / `searchTypes.ts` — enums and search param types
- `FilterDefinition.tsx` — `TabFilterType` / `FilterValues`
- `result/types.ts` — `ResultCardBasicType`
- `common/constants.ts` — `SIMPLE_FILTER_DEFAULT_HEIGHT`
- bookmark selectors typed against local slice state instead of `store.ts`

Enforced automatically by `src/app/__test__/noCircularImports.test.ts` (runs in
`yarn verify` and CI).

## Maybe later (fine to ignore)

- Store imports from UI/pages (icons, button enums, page types) — could
  move shared types to `src/types/` bit by bit while breaking cycles
- `app/layout/constant.ts` mixes global/page/layout/search constants
- Old `.tsx` icons in `src/assets/` (913-line files); icons in
  `components/icon/` hardcode colors instead of `currentColor`
- `canned.tsx` test fixture is 15,700 lines
- `ErrorBoundary` / `HealthChecker` live in `utils/` (decided to keep)
- `public/` vs `src/assets/` may hold duplicate images
- Naming convention (kebab-case folders, PascalCase components — see
  `src/README.md`) is not machine-enforced; `eslint-plugin-check-file`
  could do it (new dev dependency, install with yarn 4)
