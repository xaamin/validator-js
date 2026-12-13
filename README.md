# validatorjs-next

Data validation for JavaScript and TypeScript that works like Laravel's Validator.

The same rule strings (`'required|email|max:255'`), the same messages, wildcards, custom messages
and attribute names, and the translations of 128 languages from
[Laravel-Lang](https://github.com/Laravel-Lang/lang). Validate a form in the browser, a request in
Node or an app in React Native with the rules your Laravel backend already uses.

It is a TypeScript rewrite of [validatorjs](https://github.com/mikeerickson/validatorjs) that
follows Laravel 12/13: about 100 rules, rule objects, async rules and a static facade.

- Same rules and semantics as Laravel: implicit rules, `bail`, `nullable`, `sometimes`, `exclude_*`.
- Wildcards (`items.*.name`) on arrays and objects, with `:index` and `:position` in messages.
- Laravel's English messages, plus 128 locales you import only when needed.
- Rule objects, closures, `Rule.in()`, `Rule.when()`, `Rule.enum()`, `Password.min(8)`...
- Async rules (`exists`-like checks against your API) with `Validator.async()`.
- No dependencies. Works in browsers, Node 18+, Deno, Bun and React Native.

## Contents

- [Install](#install)
- [Quick start](#quick-start)
- [Rules](#rules)
- [Working with error messages](#working-with-error-messages)
- [Validated data](#validated-data)
- [Custom messages and attributes](#custom-messages-and-attributes)
- [Translations](#translations)
- [Arrays and wildcards](#arrays-and-wildcards)
- [Conditional rules](#conditional-rules)
- [Rule objects and closures](#rule-objects-and-closures)
- [Custom rules](#custom-rules)
- [Async rules](#async-rules)
- [Passwords](#passwords)
- [Files](#files)
- [Instances and testing](#instances-and-testing)
- [Available rules](#available-rules)
- [Differences from Laravel](#differences-from-laravel)
- [Migrating from validatorjs](#migrating-from-validatorjs)

## Install

```sh
npm install validatorjs-next
# or
yarn add validatorjs-next
# or
pnpm add validatorjs-next
```

## Quick start

```ts
import { Validator } from 'validatorjs-next'

const validation = Validator.make(
  { name: 'Dayle', email: 'dayle@example', age: 15 },
  {
    name: 'required|string|max:255',
    email: 'required|email',
    age: 'required|integer|min:18',
  },
)

validation.fails() // true
validation.errors().first('age') // 'The age field must be at least 18.'
validation.errors().messages()
// {
//   email: ['The email field must be a valid email address.'],
//   age: ['The age field must be at least 18.'],
// }
```

`Validator` is a static facade, so there is nothing to create with `new`. To get the validated
data or an exception in one step:

```ts
import { ValidationException, Validator } from 'validatorjs-next'

try {
  const data = Validator.validate(input, { title: 'required|max:255', body: 'required' })
} catch (error) {
  if (error instanceof ValidationException) {
    error.errors() // { title: ['The title field is required.'] }
    error.message // 'The title field is required. (and 1 more error)'
  }
}
```

The `validator()` helper is the same as `Validator.make()`:

```ts
import { validator } from 'validatorjs-next'

if (validator(data, rules).fails()) {
  // ...
}
```

## Rules

Write rules as a string separated by `|`, or as an array:

```ts
import { Rule } from 'validatorjs-next'

Validator.make(data, {
  title: 'required|unique_title|max:255',
  role: ['required', Rule.in(['admin', 'editor'])],
  code: ['required', 'regex:/^[A-Z]{2}|[0-9]{4}$/'],
  size: ['required', ['between', 1, 10]],
})
```

A rule string can contain `regex:` patterns with `|`; the pattern is read up to its closing
delimiter. Arrays also accept tuples (`['max', 255]`) and objects (`{ in: ['a', 'b'] }`,
`{ regex: /^\d+$/ }`). Rule names autocomplete in TypeScript.

Nested objects are flattened to dot notation, so these are the same:

```ts
{ 'user.name': 'required' }
{ user: { name: 'required' } }
```

### Stop on the first failure

`bail` stops validating an attribute after its first failure. `stopOnFirstFailure()` stops the
whole validation at the first attribute that fails:

```ts
Validator.make(data, { title: 'bail|required|max:255' })
Validator.make(data, rules).stopOnFirstFailure().fails()
```

As in Laravel, when an implicit rule like `required` fails, the other rules of that attribute do
not run.

### Optional fields

Rules other than `required` and the other implicit rules are skipped when the field is missing or
is an empty string. Mark a field `nullable` to also skip them when it is `null`:

```ts
{ publish_at: 'nullable|date' }
```

`sometimes` validates a field only when it is present in the data:

```ts
{ email: 'sometimes|required|email' }
```

`undefined` values count as missing.

## Working with error messages

`errors()` returns a `MessageBag`:

```ts
const errors = validation.errors()

errors.first('email') // first message of email, or ''
errors.get('email') // all messages of email
errors.get('items.*') // messages of every item
errors.has('email') // true
errors.hasAny(['email', 'name'])
errors.all() // every message, in a flat list
errors.messages() // { email: [...], name: [...] }
errors.keys() // ['email', 'name']
errors.count()
errors.first('email', '<li>:message</li>') // with a format
```

`failed()` returns which rules failed: `{ email: { Required: [] } }`.

## Validated data

```ts
validation.validated() // only the attributes with rules; throws when invalid
validation.safe().only(['name', 'email'])
validation.safe().except(['password'])
validation.safe(['name']) // same as safe().only(['name'])
validation.valid() // top level fields without errors
validation.invalid() // top level fields with errors
```

Arrays validated with rules for some of their keys (`'user'` with `'array'` and `'user.name'`)
only return those keys, as in Laravel. Call `Validator.includeUnvalidatedArrayKeys()` to return
whole arrays instead.

## Custom messages and attributes

The third argument holds messages and the fourth the names of the attributes:

```ts
Validator.make(
  data,
  { email: 'required|email', 'items.*.name': 'required' },
  {
    required: 'We need to know your :attribute.',
    'email.email': 'That :attribute does not look right.',
    'items.*.name.required': 'Item #:position needs a name.',
    min: { string: ':Attribute is too short.' },
  },
  { email: 'email address', 'items.*.name': 'item name' },
)
```

Messages are looked up as `attribute.rule`, then `rule`, then `attribute` (a message for every rule
of the attribute). Keys may contain `*`. The size rules (`min`, `max`, `size`, `between`, `gt`...)
accept a message per type: `numeric`, `string`, `array` and `file`.

Placeholders:

| Placeholder | Value |
| --- | --- |
| `:attribute`, `:Attribute`, `:ATTRIBUTE` | Display name of the field |
| `:input` | The value that failed |
| `:index`, `:position` | Index (0-based) and position (1-based) of a wildcard item; `:second-index`... for nested ones |
| `:min`, `:max`, `:size`, `:other`, `:value`, `:values`, `:date`, `:format`... | Parameters of the rule, as in Laravel |

Without a display name, `first_name` and `firstName` show as `first name`. Change it with
`Validator.setAttributeFormatter((attribute) => ...)` or per validation with
`validation.setAttributeFormatter()`.

Other options on a validation: `setAttributeNames()`, `addCustomAttributes()`,
`setCustomMessages()`, `setValueNames({ payment: { cc: 'credit card' } })`.

## Translations

English is built in. Import other languages and register them:

```ts
import { Validator } from 'validatorjs-next'
import es from 'validatorjs-next/lang/es'

Validator.addMessages('es', es)
Validator.setLocale('es')

Validator.make({}, { name: 'required' }).errors().first('name')
// 'El campo name es obligatorio.'
```

Lines missing in a locale use English (`Validator.setFallbackLocale()` changes it). Only the
languages you import end up in your bundle. Available: `af ak am ar as az be bg bho bm bn bs ca ceb
ckb cs cy da de de_AT de_CH doi ee el eo es et eu fa fi fil fr fy ga gd gl gu ha haw he hi hr ht hu
hy id ig is it ja ka kk km kn ko ku ky lb lg ln lo lt lv mai mg mi mk ml mn mni_Mtei mr ms mt my nb
ne nl nn oc om or pa pl ps pt pt_BR qu ro ru rw sa sc sd si sk sl sn so sq sr_Cyrl sr_Latn
sr_Latn_ME su sv sw ta te tg th ti tk tl tr tt ug uk ur uz_Cyrl uz_Latn vi xh yi yo zh_CN zh_HK zh_TW
zu`.

`addMessages()` merges, so you can also override lines, add display names or custom messages in
the same shape as Laravel's `lang/{locale}/validation.php`:

```ts
Validator.addMessages('en', {
  required: 'Please fill in :attribute.',
  custom: { email: { required: 'We need your email.' } },
  attributes: { email: 'email address' },
  values: { payment: { cc: 'credit card' } },
})
```

To set the locale of one validation: `Validator.make(data, rules).setLocale('es')`.

### Using lang.js-next

Any object with `get(key, replace?, locale?)` that returns the key when the line is missing can
translate the messages, such as a [lang.js-next](https://github.com/xaamin/lang.js-next)
translator. Then the validator reads `validation.*` from your Laravel lang files:

```ts
import { Lang } from 'lang.js-next'

Validator.setTranslator(Lang.instance())
```

## Arrays and wildcards

```ts
Validator.make(
  { users: [{ email: 'a@example.com' }, { email: 'a@example.com' }] },
  {
    users: 'required|array|min:1',
    'users.*.email': 'required|email|distinct',
  },
)
```

Wildcards work on arrays and objects, and can be nested (`orders.*.items.*.sku`). Errors are keyed
by the real attribute (`users.1.email`). Rules that point to other fields take the same indexes:
`'items.*.end': 'after:items.*.start'` compares each item with itself.

`Rule.forEach()` builds the rules of each item from its value:

```ts
{
  'contacts.*': Rule.forEach((value, attribute) => (value?.type === 'phone' ? 'required|digits:10' : 'required|email')),
}
```

## Conditional rules

All of Laravel's conditional rules are available as strings: `required_if:type,company`,
`exclude_unless:has_appointment,true`, `prohibits:other`, `missing_with:a,b`... In addition:

```ts
import { Rule } from 'validatorjs-next'

{
  company: [Rule.requiredIf(() => user.isBusiness)],
  coupon: [Rule.excludeIf(!cart.hasDiscounts)],
  notes: Rule.when((data) => data.type === 'other', 'required|string', 'nullable'),
}
```

Add rules after creating the validation with `sometimes()`:

```ts
const validation = Validator.make(data, { games: 'required|numeric' })

validation.sometimes('reason', 'required|max:500', (input) => input.games >= 100)
validation.sometimes('channels.*.name', 'required', (input, item) => item.type === 'email')
```

And run checks after the rules with `after()`:

```ts
validation.after((validator) => {
  if (somethingElseIsInvalid()) {
    validator.errors().add('field', 'Something is wrong with this field!')
  }
})
```

## Rule objects and closures

A closure receives the attribute, the value and a `fail` callback:

```ts
Validator.make(data, {
  title: [
    'required',
    (attribute, value, fail) => {
      if (value === 'foo') fail('The :attribute is invalid.')
    },
  ],
})
```

An object (or class) with `validate()` works the same; set `implicit = true` to run it on missing
or empty values too. `fail()` accepts a message, a translation key like `'validation.uppercase'`,
and replacements: `fail('The :attribute must be at least :min.', { min: 3 })`.

```ts
import type { ValidationRule } from 'validatorjs-next'

class Uppercase implements ValidationRule {
  validate(attribute: string, value: unknown, fail: (message?: string) => void) {
    if (String(value).toUpperCase() !== value) fail('The :attribute must be uppercase.')
  }
}

Validator.make(data, { name: ['required', new Uppercase()] })
```

Objects with `passes()` and `message()` (Laravel's older contract) work too. Objects with
`setData(data)` or `setValidator(validator)` receive the data or the validation first.

Built-in rule objects: `Rule.in()`, `Rule.notIn()`, `Rule.enum()` (TypeScript enums, objects or
lists, with `.only()` and `.except()`), `Rule.anyOf([rulesA, rulesB])`, `Rule.array(keys)`,
`Rule.contains()`, `Rule.doesntContain()`, and fluent `Rule.date()`, `Rule.numeric()` and
`Rule.email()`:

```ts
{
  status: [Rule.enum(Status).except(Status.Archived)],
  starts_at: [Rule.date().format('Y-m-d').afterToday()],
  amount: [Rule.numeric().decimal(0, 2).min(1).max(1000)],
  email: [Rule.email().strict()],
}
```

## Custom rules

Register a rule for every validation with `extend()`. The callback receives the attribute, the
value, the parameters and the validation:

```ts
Validator.extend(
  'foo_bar',
  (attribute, value, parameters) => value === parameters.join(''),
  'The :attribute must be :expected.',
)

Validator.replacer('foo_bar', (message, attribute, rule, parameters) =>
  message.replace(':expected', parameters.join('')),
)

Validator.make({ code: 'foobar' }, { code: 'foo_bar:foo,bar' }).passes() // true
```

`extendImplicit()` registers a rule that runs on missing and empty values, and `extendDependent()`
one whose parameters name other fields (they get the indexes of wildcards). A line for the rule in
your translations (`validation.foo_bar`) takes precedence over the message given to `extend()`.

## Async rules

Rules may return a promise, for example to check something against your API. Create those
validations with `Validator.async()` instead of `Validator.make()`: the methods are the same, but
`passes()`, `fails()` and `validate()` return promises.

```ts
Validator.extend(
  'available',
  async (attribute, value) => {
    const response = await fetch(`/api/usernames/${encodeURIComponent(String(value))}`)

    return response.status === 404
  },
  'The :attribute has already been taken.',
)

const validation = Validator.async(data, { username: 'required|available', email: 'required|email' })

if (await validation.fails()) {
  validation.errors().first('username')
}

const validated = await Validator.async(data, rules).validate()
```

The mode is part of the type, so TypeScript knows what you get: `Validator.make()` returns
`boolean` and the data, `Validator.async()` returns `Promise<boolean>` and `Promise<data>`.

- A sync validation (`make()`) that meets an async rule throws an error telling you to use
  `Validator.async()`, so a promise is never mistaken for a result.
- Attributes with async rules are validated concurrently (`Promise.all`). The rules of one
  attribute run in order, so `bail` and a failed `required` still stop the rest.
- Errors keep the order of the rules, whichever promise resolves first.
- With `stopOnFirstFailure()`, each attribute waits for the previous one.
- Read `errors()`, `validated()` or `safe()` after the promise resolves; before that they throw.
- A rejected promise rejects `passes()` instead of counting as a failed rule.

## Passwords

```ts
import { Password } from 'validatorjs-next'

Password.defaults(() => Password.min(8).letters().mixedCase().numbers().symbols())

Validator.make(data, {
  password: ['required', 'confirmed', Password.default()],
  new_password: Password.required(),
})
```

`uncompromised()` checks [Have I Been Pwned](https://haveibeenpwned.com/Passwords) with
k-anonymity (only 5 characters of the SHA-1 hash are sent), so validate with `Validator.async()`. Replace the
check with `Password.setUncompromisedVerifier((password, threshold) => ...)`.

## Files

`file`, `image`, `mimes`, `mimetypes`, `extensions` and the size rules (in kilobytes) work with
`File` and `Blob` objects:

```ts
Validator.make({ avatar: input.files[0] }, { avatar: 'required|image|max:2048' })
```

`mimes` uses the MIME type of the file, or its extension when the type is unknown.

## Instances and testing

`Validator` wraps one `Factory`. Create your own factories to keep separate rules, locales or
translators:

```ts
import { Factory } from 'validatorjs-next'
import es from 'validatorjs-next/lang/es'

const factory = new Factory({ locale: 'es', messages: { es } })

factory.extend('slug', (attribute, value) => /^[a-z0-9-]+$/.test(String(value)))
factory.make(data, rules).passes()
```

In tests, `Validator.swap(factory)` replaces the shared factory and `Validator.reset()` restores a
fresh one.

## Available rules

**Presence:** `accepted`, `accepted_if`, `declined`, `declined_if`, `filled`, `present`,
`present_if`, `present_unless`, `present_with`, `present_with_all`, `missing`, `missing_if`,
`missing_unless`, `missing_with`, `missing_with_all`, `required`, `required_if`,
`required_if_accepted`, `required_if_declined`, `required_unless`, `required_with`,
`required_with_all`, `required_without`, `required_without_all`, `required_array_keys`,
`prohibited`, `prohibited_if`, `prohibited_if_accepted`, `prohibited_if_declined`,
`prohibited_unless`, `prohibits`, `exclude`, `exclude_if`, `exclude_unless`, `exclude_with`,
`exclude_without`, `sometimes`, `nullable`, `bail`.

**Types:** `array`, `list`, `boolean`, `decimal`, `integer`, `json`, `numeric`, `string`.

**Sizes and numbers:** `between`, `digits`, `digits_between`, `gt`, `gte`, `lt`, `lte`, `max`,
`max_digits`, `min`, `min_digits`, `multiple_of`, `size`.

**Strings:** `alpha`, `alpha_dash`, `alpha_num`, `ascii`, `base64`, `doesnt_end_with`,
`doesnt_start_with`, `email`, `ends_with`, `hex_color`, `ip`, `ipv4`, `ipv6`, `lowercase`,
`mac_address`, `not_regex`, `regex`, `starts_with`, `timezone`, `ulid`, `uppercase`, `url`, `uuid`.

**Comparisons and lists:** `confirmed`, `contains`, `different`, `distinct`, `doesnt_contain`,
`in`, `in_array`, `in_array_keys`, `not_in`, `same`, `enum` (via `Rule.enum()`).

**Dates:** `after`, `after_or_equal`, `before`, `before_or_equal`, `date`, `date_equals`,
`date_format`.

**Files:** `extensions`, `file`, `image`, `mimes`, `mimetypes`.

## Differences from Laravel

Some rules need a server or PHP and are not included: `active_url`, `current_password`,
`dimensions`, `encoding`, `exists`, `unique`, `can` and `uploaded`. Write `exists` and `unique` as
[async rules](#async-rules) against your API.

Where JavaScript has no PHP equivalent:

- JavaScript numbers are numeric for the size rules even without `numeric`: `{ age: 15 }` with
  `min:18` compares 15 with 18 (Laravel would count characters of an integer without `numeric`).
- Plain objects are arrays (like PHP's associative arrays): they pass `array` and their size is
  their number of keys. `list` only accepts real arrays.
- `undefined` is a missing value; `null` is `null`.
- `date` accepts `Date` objects and the common formats: ISO 8601 (`2024-01-15`,
  `2024-01-15T10:30:00Z`), `2024/01/15`, `01/15/2024`, `15-01-2024`, `15.01.2024`, `15 January 2024`
  and `January 15, 2024`, with optional time and offset. Dates that do not exist fail. Timestamps
  (numbers) fail, as in Laravel. `before`/`after` also accept `now`, `today`, `tomorrow`,
  `yesterday`, `midnight` and offsets such as `+1 day`, `2 weeks ago` or `next month`.
- `email` supports `rfc` (default), `strict`, `filter` and `filter_unicode`; `dns` and `spoof` are
  ignored.
- `url` accepts any scheme (Laravel lists the IANA ones); restrict them with `url:http,https`.
- `timezone:per_country` accepts any timezone.
- `regex` takes PHP patterns with delimiters; the `x` and `U` modifiers are not supported.

## Migrating from validatorjs

| validatorjs | validatorjs-next |
| --- | --- |
| `new Validator(data, rules, messages)` | `Validator.make(data, rules, messages, attributes)` |
| `validation.passes()` / `fails()` | the same |
| `validation.passes(callback)` / `checkAsync()` | `await Validator.async(data, rules).passes()` |
| `validation.errors.first('x')` (returns `false`) | `validation.errors().first('x')` (returns `''`) |
| `validation.errors.all()` (object) | `validation.errors().messages()`; `all()` is a flat list |
| `Validator.register(name, (value, req, attribute) => ...)` | `Validator.extend(name, (attribute, value, parameters) => ...)` |
| `Validator.registerImplicit` / `registerAsync` | `Validator.extendImplicit`; any rule may return a promise |
| `Validator.useLang('es')` | `Validator.addMessages('es', es)` and `Validator.setLocale('es')` |
| `Validator.setMessages(lang, messages)` | `Validator.addMessages(lang, messages)` |
| `validation.setAttributeNames()` / `setAttributeFormatter()` | the same |
| `Validator.stopOnError(true)` | `validation.stopOnFirstFailure()` or the `bail` rule |
| Custom message key `'required.email'` | `'email.required'`, as in Laravel |
| `hex` rule | `regex:/^[0-9a-f]+$/i` (or `hex_color` for colors) |

The messages are Laravel's current ones (`The name field is required.`), the `boolean` rule no
longer accepts `'true'`/`'false'` strings, `alpha*` rules accept Unicode letters (use `alpha:ascii`
for A-Z only), and old locale names map to Laravel-Lang's: `nb_NO` → `nb`, `ua` → `uk`,
`zh` → `zh_CN`, `sr` → `sr_Latn`, `se` → `sv`.

Bugs of validatorjs fixed here: `required_if` with numbers and booleans, `required_without` with
empty arrays, `before`/`after` with dates and fields, `digits` with spaces, `in` with `0`, min/max
messages for arrays, custom names of wildcard attributes, `register()` on a language that was not
loaded, undeclared variables in `ipv4`/`ipv6`, localhost URLs, regex rules with `|`, and dynamic
`require()` of languages that broke Vite and other bundlers.

## License

MIT. Translations from [Laravel-Lang](https://github.com/Laravel-Lang/lang) (MIT).
