# Contributing

## Setup

```sh
npm install
npm test          # tests with coverage
npm run typecheck
npm run lint
npm run build
```

## Coverage

`npm test` fails below 100% of statements, branches, functions and lines. Cover new behavior with a
test; if a branch can never run, remove it instead of ignoring it.

## Staying compatible with Laravel

Each rule follows the matching `validateXxx()` method of Laravel's `ValidatesAttributes` trait, and
messages and placeholders follow `FormatsMessages` and `ReplacesAttributes`. When Laravel changes a
rule, change it here the same way and add a test with the case. Document any intentional
difference in the README ("Differences from Laravel").

### English lines

`src/lang/en.ts` is Laravel's `src/Illuminate/Translation/lang/en/validation.php`. Update it by hand
when Laravel adds or changes a line.

### Other languages

`src/lang/<locale>.ts` are generated from Laravel-Lang. Do not edit them by hand:

```sh
npm run lang                                  # downloads from GitHub
node scripts/generate-lang.mjs --from <dir>   # reads <dir>/<locale>.json (Laravel-Lang php.json files)
```

Only keys that exist in `src/lang/en.ts` are kept.
