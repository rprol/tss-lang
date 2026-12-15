---
title: Programming
parent: Language
nav_order: 7
---

# Programming

TSS has a small, typed language for computing values at compile time: `let`, expressions, functions, mixins and loops. Nothing of it reaches the CSS but the results.

## let

`let` names a value. The type is optional; when given, the value is checked.

<!-- check -->
```scss
let scale: length[] = [4px, 8px, 16px];
let fonts = ["Inter", system-ui, sans-serif];

class Text {
  padding: scale[1] scale[2];
  font-family: fonts;
}
```

```css
.text {
  padding: 8px 16px;
  font-family: "Inter", system-ui, sans-serif;
}
```

Lists are indexed from 0 and print comma-separated. Types are the token types (`color`, `length`, `number`, `percentage`, `time`, `string`, `any`), unions of strings (`"row" | "column"`), `type` aliases, and lists of any of them (`length[]`).

## Expressions

Expressions are used in `let`, function bodies, loop sources, arguments, and in values between parentheses:

- arithmetic: `+`, `-`, `*`, `/` (write spaces around a minus: `a - b`; `a -b` reads as `a` and `-b`),
- comparisons: `==`, `!=`, `>=`, `<=`, `>`, `<`,
- `if … { … } else if … { … } else { … }`,
- lists `[a, b]`, indexing `list[0]`, token references, function calls, numbers with units, colors and strings.

The units are checked: the same units add up, a plain number multiplies or divides anything, dividing by the same unit gives a plain number, and different units (or CSS variables) give `calc()`. Adding a plain number to a length, multiplying two lengths and dividing by zero are errors.

A name is looked up in this order: loop variables and parameters, then `let`, then token groups; anything else is a CSS keyword.

### Math in values

In a declaration, `*` is computed directly, but `/` stays the CSS separator (as in `font: 16px/1.5 serif`). Put math in parentheses to compute it:

<!-- check -->
```scss
tokens Space { md: length = 8px; }

class Box {
  padding: (Space.md / 2) (Space.md * 3 - 4px);
  width: (100% - 2rem);
}
```

```css
.box {
  padding: 4px 20px;
  width: calc(100% - 2rem);
}
```

## Functions

`function name(params): type => expression;` Parameters can have types and defaults. The number of arguments, their types and the return type are checked. Functions can't call themselves.

<!-- check -->
```scss
function rem(px: number): length => (px / 16) * 1rem;
function pick(n: number, fallback: length = 4px): length => if n > 2 { 8px } else if n == 1 { 2px } else { fallback };

tokens Type { body: length = rem(16); title: length = rem(32); }

class Title {
  font-size: Type.title;
  margin: pick(3) pick(1) pick(0);
}
```

```css
.title {
  font-size: 2rem;
  margin: 8px 2px 4px;
}
```

Each function body is also checked once with sample values of its parameter types, so a unit mistake shows up even before the function is called:

<!-- check -->
```scss
function double(x: length): length => x * 2px;
function half(x: length): length => x / 2px;

tokens Space { md: length = 8px; }
class Box { width: half(Space.md); }
```

```text
1:39 error Cannot multiply px by px: one side must be a plain number. (checked with x = 1px)
5:20 error half() must return a length, but returned "4".
```

## Mixins

A mixin is a reusable piece of a class body, with optional parameters. `use` applies it **in source order**: a declaration after `use` overrides the mixin, and the mixin's states and media queries appear where `use` is written. Parameters with a union type become plain keywords (`"column"` gives `column`). Mixins can use other mixins, but not themselves.

<!-- check -->
```scss
mixin center(direction: "row" | "column" = "row") {
  display: flex;
  flex-direction: direction;
  align-items: center;
  &:hover { opacity: 0.9; }
}

class Hero {
  display: block;
  use center("column");
  align-items: start;
}
```

```css
.hero {
  display: flex;
  flex-direction: column;
  align-items: start;
}

.hero:hover {
  opacity: 0.9;
}
```

Problems inside a mixin are reported at the `use`, because that's where the values come from:

<!-- check -->
```scss
mixin pad(size: length) { padding: size; margin: size * size; }

class Card {
  use pad(4px);
}
```

```text
4:3 error In pad(): Cannot multiply px by px: one side must be a plain number.
```

The [layout library](layout-library.md) has ready-made mixins for common layouts.

## Loops

`for` generates classes. A class inside a loop needs a template name like `` `p-${name}` ``, which is kebab-cased. Loops can go over:

- a token group or a themed interface, with `(name, value)`: `for (name, size) in Space`,
- a list, with `(index, item)` or just `item`: `for (i, x) in scale`, `for x in scale`,
- a range of whole numbers, inclusive `1..=4` or exclusive `0..3`.

<!-- check -->
```scss
tokens Space { sm: length = 4px; md: length = 8px; }

for (name, size) in Space {
  class `p-${name}` { padding: size; }
}

for i in 1..=2 {
  class `order-${i}` { order: i; }
}
```

```css
.p-sm {
  padding: 4px;
}

.p-md {
  padding: 8px;
}

.order-1 {
  order: 1;
}

.order-2 {
  order: 2;
}
```

Loops can be nested. Generated classes can use `extends`, states, media queries and variants, but not `implements` yet. Generated names must be unique across the stylesheet, and a loop can run at most 1000 times.

Every generated class is checked with its real values. A problem is reported once per source line, with the first iteration that has it:

<!-- check -->
```scss
tokens Space { sm: length = 4px; md: length = 8px; }

for (name, size) in Space {
  class `h-${name}` { height: size * 2px; }
}
```

```text
4:36 error Cannot multiply px by px: one side must be a plain number. (when name = sm, size = 4px, and 1 more)
```

Loop variables and parameters are plain names, so they can't be type names like `color` or `length`.
