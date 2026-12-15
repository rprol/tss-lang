---
title: Diagnostics
parent: Reference
nav_order: 1
---

# Diagnostics
{: .no_toc }

Every message the compiler can report, by area, with what to do about it. Errors stop the output; warnings never do. Names in quotes, like `"Space"`, stand for the names in your file.
{: .fs-5 .fw-300 }

1. TOC
{:toc}

## Syntax

At most one syntax error is reported per line, and other problems on that line are left out until it is fixed, because they are usually caused by it.

<!-- check -->
```scss
tokens Space: length { md = 8px; }
tokens Old {
  length gap = 4px;
}

fn half(x: length): length => x / 2;

class Card {
  padding: Space.md
}
```

```text
3:10 error The type goes after the name: write "gap: length = …;".
6:1 error Functions are declared with "function": write "function half(…)".
10:1 error Expected ";" but found "}".
```

| Message | What to do |
|:--|:--|
| `Expected ";" but found "}".` | Add what is expected, here the `;` ending a declaration. |
| `Unexpected end of file: expected "}". Is a "}" missing?` | A block is not closed. Find the `{` without its `}`. |
| `Unexpected "}": there is no block to close here.` | Remove the extra `}`. |
| `Unclosed string: add the closing ".` | Close the string on the same line. |
| ``Unclosed template name: add the closing "`".`` | Close the template class name with a backtick. |
| `Unexpected character "…".` | Remove it; TSS has no use for it. |
| `"@keyframes" is not supported yet. Keep it in a plain CSS file next to the TSS output.` | See [what isn't supported yet](faq.md#what-isnt-supported-yet). |
| `"@media" goes inside a class: class Card { @media … { … } }.` | Queries style a class, so they are written in its body. |
| `Unexpected "body". Styles for elements go in a global block: global { body { … } }.` | Put element styles in a [global block](global-styles.md). |
| `The type goes after the name: write "md: length = …;".` | Write tokens as `name: type = value;`. |
| `Functions are declared with "function": write "function half(…)".` | Use the keyword `function`. |

## Names

Every name is resolved: properties, tokens, theme members, classes, interfaces, mixins, functions, types, variant cases, pseudo-classes and media features. When a name is close to a known one, the message suggests it.

<!-- check -->
```scss
tokens Space: length { md = 8px; }

class Card extends Crad {
  colr: red;
  padding: Space.mdd;
}
```

```text
3:20 error Unknown class "Crad". Did you mean "Card"?
4:3 error Unknown CSS property "colr". Did you mean "color"?
5:12 error "Space" has no member "mdd". Did you mean "Space.md"?
```

| Message | What to do |
|:--|:--|
| `Unknown CSS property "colr". Did you mean "color"?` | Fix the spelling. Vendor-prefixed and custom properties (`--x`) are accepted. |
| `Unknown token "Spcae.md". Did you mean "Space.md"?` | Fix the group name. |
| `"Space" has no member "mdd". Did you mean "Space.md"?` | Fix the member name, or add the token. |
| `Unknown class "Crad". Did you mean "Card"?` | The same goes for interfaces, mixins, functions and types. |
| `Duplicate token "Space.md": it is already defined on line 2.` | Rename or remove one. The same goes for members, parameters and options. |
| `Duplicate name "Card": the class on line 3 already uses it.` | Top-level names share one namespace: classes, token groups, interfaces, themes, types, mixins and functions. |

## Values and types

Each declaration is checked against the CSS grammar of its property: first by the declared types of the tokens in it, then by the value they produce. The type check comes first, so it names the token that doesn't fit.

<!-- check -->
```scss
tokens Space: length { md = 8px; }
tokens Brand: color { main = #2563eb; }

class Card {
  width: Brand.main;
  margin: 12pxx;
  padding: Space.md * 2px;
}
```

```text
5:10 error Type mismatch in "width": Brand.main is a color.
6:11 error Invalid value "12pxx" for "margin".
7:21 error Cannot multiply px by px: one side must be a plain number.
```

| Message | What to do |
|:--|:--|
| `Type mismatch in "width": Brand.main is a color.` | Use a token of a type the property accepts. |
| `Invalid value "12pxx" for "margin".` | Fix the value; it isn't valid CSS for that property. |
| `Cannot multiply px by px: one side must be a plain number.` | Multiply a length by a plain number: `Space.md * 2`. |
| `Cannot add "1px" and "2": give the plain number a unit.` | Both sides of `+` and `-` need units, or neither. |
| `Cannot divide px by rem: use the same unit on both sides, or a plain number on the right.` | Divide by a plain number, or by the same unit to get a ratio. |
| `Division by zero in "8px / 0".` | Divide by something else. |

Math between different units, like `100% - 2rem`, is not an error: it becomes `calc(100% - 2rem)`. See [Math in values](programming.md#math-in-values).

## Tokens

<!-- check -->
```scss
tokens Theme {
  accent: color = 12px;
  gap = 4px;
  a: length = Theme.b;
  b: length = Theme.a;
}
```

```text
2:19 error Token "Theme.accent" is a color, but "12px" is not a color.
3:3 error Token "Theme.gap" needs a type: write "gap: length = …;", or give the whole group one: "tokens Theme: length { … }".
4:15 error Token "Theme.a" refers to itself: Theme.a → Theme.b → Theme.a.
```

| Message | What to do |
|:--|:--|
| `Token "Theme.accent" is a color, but "12px" is not a color.` | Fix the value or the type. |
| `Type mismatch in token "Theme.big": Theme.accent is a color, but the token is a length.` | A token built from other tokens must have their type. |
| `Token "Theme.gap" needs a type: write "gap: length = …;", or give the whole group one: "tokens Theme: length { … }".` | Give the token a type, or the group one type for all its tokens. |
| `Token "Theme.a" refers to itself: Theme.a → Theme.b → Theme.a.` | Break the cycle. |

## Themes

<!-- check -->
```scss
interface Palette { bg: color; text: color; }

default theme Light implements Palette { bg = white; text = 12px; }
default theme Dark implements Palette { bg = black; txt = white; }
```

```text
3:61 error Theme "Light" sets text to "12px", but Palette.text is a color.
4:1 error Only one theme can be the default for "Palette", but "Light" is already the default.
4:15 error Theme "Dark" does not implement "Palette": missing text (color).
4:53 error "Palette" has no member "txt", so theme "Dark" can't set it. Did you mean "text"?
```

| Message | What to do |
|:--|:--|
| `Theme "Dark" does not implement "Palette": missing text (color).` | Set every member of the interface. |
| `"Palette" has no member "txt", so theme "Dark" can't set it. Did you mean "text"?` | Fix the name, or add the member to the interface. |
| `Theme "Light" sets text to "12px", but Palette.text is a color.` | Fix the value. |
| `text is declared as length here, but Palette.text is a color.` | Remove the type in the theme (the interface decides it), or fix it. |
| `Theme "Dark" is the default for "Palette", so "dark" has no effect. Make another theme the default.` | A [dark theme](themes-and-contracts.md#automatic-dark-mode) applies on dark systems on top of the default; mark another theme `default`. |
| `Only one theme can be the dark theme for "Palette", but "Dark" already is.` | Remove `dark` from all but one theme. |
| `Only one theme can be the default for "Palette", but "Light" is already the default.` | Remove `default` from all but one theme. Without any `default`, the first theme is the default. |
| `Theme "Light" can't implement "Surface": background is a rule for classes.` | That interface is a [contract](themes-and-contracts.md#contracts); themes implement interfaces of typed values. |
| `Palette.bg is used, but no theme implements "Palette", so it has no value.` (warning) | Add a theme for the interface. |

## Contracts

<!-- check -->
```scss
tokens Space: length { md = 8px; }
interface Palette { surface: color; }
default theme Light implements Palette { surface = white; }
interface Surface { background: Palette; padding: Space; radius: length; }

class Card implements Surface {
  background: white;
  padding: 8px;
}
```

```text
4:58 error Unknown CSS property "radius" in contract "Surface".
6:7 error Class "Card" does not implement "Surface": missing radius.
7:15 error background must use tokens from "Palette", not "white".
8:12 error padding must use tokens from "Space", not "8px".
```

| Message | What to do |
|:--|:--|
| `Class "Card" does not implement "Surface": missing radius.` | Set every property the contract lists. Inherited declarations count. |
| `background must use tokens from "Palette", not "white".` | Use a member of the named group or interface. Keywords like `solid` are allowed next to them. |
| `border-radius in "Card" must be a length (contract "Shape"), but "red" is not.` | Fix the value. |
| `Unknown CSS property "radius" in contract "Surface".` | Contract members are CSS property names, like `border-radius`. |

## Variants

<!-- check -->
```scss
type Size = "sm" | "md" | "lg";

class Button {
  variants {
    size: Size = "xl" {
      sm { }
      md { }
      xs { }
    }
    tone { }
  }
}
```

```text
5:5 error Variant "size" needs a case for every option: missing "lg". Add "lg { }".
5:18 error Default "xl" is not an option of variant "size".
8:7 error Variant "size" has no option "xs".
10:5 error Variant "tone" needs a type, like tone: "sm" | "lg" { … }.
```

| Message | What to do |
|:--|:--|
| `Variant "size" needs a case for every option: missing "lg". Add "lg { }".` | Add the case, even if it's empty. |
| `Variant "size" has no option "xs".` | Fix the case name, or add the option to the type. |
| `Default "xl" is not an option of variant "size".` | Use one of the options. |
| <code>Variant "tone" needs a type, like tone: "sm" &#124; "lg" { … }.</code> | Name a `type`, or list the options inline. |
| `Duplicate variant "size" in "Button".` / `Duplicate case "sm" in variant "size".` | Remove one. |
| `Variants must be written directly in the class body.` | Move `variants` out of nested rules and media queries. |

## Fields

| Message | What to do |
|:--|:--|
| `The default of field "value" must be a percentage, but "50px" is not.` | Fix the default or the type. |
| `Type mismatch in "color": size is a length (a field of "Progress").` | Use the field where its type fits. |
| `Duplicate field "value" in "Progress": it is already defined on line 2.` | Rename or remove one. |
| `Fields must be written directly in the class body.` | Move `fields` out of nested rules and media queries. Mixins and generated classes can't have fields yet. |

## Selectors

<!-- check -->
```scss
class Link {
  &:hovr { text-decoration: underline; }
  &:placeholder { opacity: 0.5; }
  &::after { display: inline-block; }
  & > > span { font-weight: bold; }
}
```

```text
2:3 error Unknown pseudo-class ":hovr". Did you mean ":hover"?
3:3 error "placeholder" is a pseudo-element: write "::placeholder" with two colons.
4:3 warning "::after" has no "content" in "Link", so it won't show. Add content: "";
5:3 error Invalid selector "& > > span": two combinators in a row.
```

| Message | What to do |
|:--|:--|
| `Unknown pseudo-class ":hovr". Did you mean ":hover"?` | Fix the spelling. |
| `"placeholder" is a pseudo-element: write "::placeholder" with two colons.` | Use `::` for pseudo-elements and `:` for pseudo-classes. The old one-colon forms `:before`, `:after`, `:first-line` and `:first-letter` are accepted. |
| `"hover" is a pseudo-class: write ":hover" with one colon.` | The reverse. |
| `"::after" has no "content" in "Link", so it won't show. Add content: "";` (warning) | `::before` and `::after` need `content` to render. |
| `Invalid selector "& > > span": two combinators in a row.` | Remove one combinator. |

## Media queries

<!-- check -->
```scss
interface Palette { accent: color; }
default theme Light implements Palette { accent = blue; }

class Grid {
  @media (min-widht: 600px) { gap: 0; }
  @media (orientation > portrait) { gap: 0; }
  @media (hover) and (width >= Palette.accent) { gap: 0; }
}
```

```text
5:10 error Unknown media feature "min-widht". Did you mean "min-width"?
6:10 error "orientation" can't use ">": it is not a range feature. Write "(orientation: portrait)".
7:22 error Media queries can't use CSS variables, so "Palette.accent" won't work here. Use a token.
```

| Message | What to do |
|:--|:--|
| `Unknown media feature "min-widht". Did you mean "min-width"?` | Fix the spelling. |
| `"orientation" can't use ">": it is not a range feature. Write "(orientation: portrait)".` | Use `:` for discrete features. |
| `Media queries can't use CSS variables, so "Palette.accent" won't work here. Use a token.` | Theme members are `var()`, which media queries can't read. Use a token. |
| `Unknown value "sideways" for "orientation".` | Use one of the feature's values. |
| `Unknown media type "screem". Did you mean "screen"?` | Fix the spelling. |

## Container and feature queries

<!-- check -->
```scss
class Slot { container: card / inline-size; }

class Card {
  @container crad (width >= 400px) { display: flex; }
  @container card (width >= 400px), (height >= 400px) { display: flex; }
  @supports (display) { display: grid; }
}
```

```text
4:14 error No class declares the container "crad". Did you mean "card"?
5:35 error A container query has one condition: join features with "and" or "or" instead of a comma.
6:13 error "(display)" needs a value in @supports: write "(display: …)".
```

| Message | What to do |
|:--|:--|
| `No class declares the container "crad". Did you mean "card"?` | Fix the name, or declare the container in a class: `container: crad / inline-size;`. |
| `Unknown container feature "widht". Did you mean "width"?` | Container queries test size features and `orientation`. |
| `A container query has one condition: join features with "and" or "or" instead of a comma.` | Write `(width >= 400px) or (height >= 400px)`. |
| `"(display)" needs a value in @supports: write "(display: …)".` | `@supports` tests a property with a value. |
| `Invalid @supports condition "…": don't mix "and" and "or" without parentheses.` | Use only `and`, or only `or`, in one condition. |

## Programming

<!-- check -->
```scss
function double(x: length): length => x * 2;
function loop(n: number): number => loop(n);

let gap: length = "wide";

class A {
  width: double(4px, 2);
}

for i in 0..5000 {
  class `w-${i}` { order: i; }
}
```

```text
2:10 error Function "loop" calls itself: loop → loop. Recursion is not supported.
4:19 error "gap" is declared as length, but its value is ""wide"".
7:10 error double() takes 1 argument, but got 2.
10:10 error This loop would run 5000 times; the limit is 1000.
```

| Message | What to do |
|:--|:--|
| `double() takes 1 argument, but got 2.` | Pass the right number of arguments. |
| `Argument "x" of double() must be a length, but got "red".` | Pass a value of the parameter's type. |
| `double() must return a length, but returned "4".` | Fix the body or the return type. |
| `Function "loop" calls itself: loop → loop. Recursion is not supported.` | Rewrite without recursion; a loop can often do the job. |
| `"gap" is declared as length, but its value is ""wide"".` | Fix the value or the type of the `let`. |
| `This loop would run 5000 times; the limit is 1000.` | Loops are limited to 1000 passes. |
| ``Classes inside a loop need a template name like `w-${i}`, or every iteration would create the same class.`` | Give generated classes a template name. |
| `Class name "w-1" is generated more than once.` | Make the template name unique per pass. |
| ``Template names like `p-${name}` only work inside a loop.`` | Use a plain name outside loops. |
| `Mixin "a" uses itself: a → b → a.` | Break the cycle. |
| `Index 3 is out of range: "scale" has 3 items (0 to 2).` | Use an index within the list. |
| `Cannot loop over "8px": loops run over ranges, lists, token groups and theme interfaces.` | Loop over a range like `1..=4`, a list, or a group. |

When a problem is inside a function or a mixin body, it is checked with sample values for the parameters, and the message says which: `(checked with x = 1px)`. Problems in code that a loop or a mixin generates are reported once, at the line that produced them.

## Global rules

| Message | What to do |
|:--|:--|
| `".card" is the class "Card": style it in the class, so its checks and types apply.` | Move the declarations into the class. See [Global styles](global-styles.md). |
| `"&" stands for the class in a nested rule, and a global rule has none: write the selector in full, like ":hover".` | Write the full selector. Inside a global rule, nested `&` rules work. |
| `Variants belong to a class: global rules can't have them.` | Use a class for variants and fields. |

## Animations and fonts

| Message | What to do |
|:--|:--|
| `Keyframe "50" must be "from", "to" or a percentage like 50%.` | Write the stop as a percentage. |
| `Keyframe "120%" must be between 0% and 100%.` | Keep stops between 0% and 100%. |
| `"!important" is ignored in keyframes: remove it.` | Browsers ignore it there. |
| `Unknown animation "fadeIm". Did you mean "fadeIn"?` (warning) | Fix the name, or ignore it if plain CSS declares the keyframes. See [Animations and fonts](animations-and-fonts.md). |
| `Unknown @font-face descriptor "font-wieght". Did you mean "font-weight"?` | Fix the descriptor name. |
| `Invalid value "fast" for "font-display" in @font-face.` | Use a value the descriptor accepts. |
| `@font-face needs a "src": …` / `@font-face needs a "font-family": …` | Add the missing descriptor. |

## Layers

| Message | What to do |
|:--|:--|
| `Declare the order of the layers first, at the top of the file: "@layer components;". Later layers win over earlier ones.` | Add the order statement. See [Cascade layers](layers.md). |
| `Layer "componets" is not in the layer order "@layer base, components;". Did you mean "components"?` | Fix the name, or add the layer to the order. |
| `The layer order is already declared on line 1: declare it once, with every layer.` | Keep one order statement. |

## Imports

| Message | What to do |
|:--|:--|
| `Can't find "token.tss" next to this file. Did you mean "tokens.tss"?` | Fix the path, relative to the importing file. See [Imports](imports.md). |
| `Import cycle: a.tss → b.tss → a.tss. …` | Move what the files share into a third file. |
| `"Space" is already declared in "tokens.tss", which this file imports. Rename one of them.` | Names are shared across imported files. |

## Recommendations

Warnings that suggest a token for a hard-coded design value. They never stop the build. See [Token recommendations](type-checking.md#token-recommendations).

<!-- check -->
```scss
tokens Space: length { md = 16px; }

class Card {
  padding: 16px;
  margin: 12px;
  color: #333;
}
```

```text
4:12 warning Hard-coded spacing "16px" in padding. Use a token: Space.md is 16px.
5:11 warning Hard-coded spacing "12px" in margin. Consider a length token.
6:10 warning Hard-coded color "#333" in color. Consider a color token.
```

| Message | What to do |
|:--|:--|
| `Hard-coded spacing "16px" in padding. Use a token: Space.md is 16px.` | A token has this exact value: use it. |
| `Hard-coded spacing "12px" in margin. Consider a length token.` | No token has this value: add one, or use the closest. |
| `Hard-coded color "#333" in color. Consider a color token.` | The same for colors, radii, typography, motion and shadows. |

Values like `0`, `auto`, `100%`, `1px` borders and keywords are never flagged.

## Layout

Warnings for declarations that can't have an effect, given every `display` value of the class. See [Layout checks](type-checking.md#layout-checks).

| Message | What to do |
|:--|:--|
| `gap has no effect: "Panel" is never a flex or grid container (it has display: block). Use display: flex or grid, or remove gap.` | Make the class a flex or grid container, or remove the declaration. `column-gap` also works with `columns`. |
| `flex-wrap has no effect: "Panel" is never a flex container (it has display: block).` | The same for `flex-direction` and `flex-flow`. |
| `grid-template-columns has no effect: "Panel" is never a grid container (it has display: flex).` | The same for the other `grid-template-*` and `grid-auto-*` properties. |
| `vertical-align has no effect: "Panel" has display: block, and it only applies to inline boxes and table cells.` | Align with flex or grid properties instead. |
| `width has no effect: "Tag" has display: inline. Use inline-block to give it a size.` | The same for heights, minimums, maximums and `aspect-ratio`. |
