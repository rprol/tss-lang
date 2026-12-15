---
title: Global styles
parent: Language
nav_order: 6.5
---

# Global styles
{: .no_toc }

A `global` block styles elements: a reset, the page's typography, links. Its rules are checked like classes.
{: .fs-5 .fw-300 }

1. TOC
{:toc}

## Writing global rules

Each rule in the block starts with a selector, written as in CSS: element names, `*`, `:root`, attributes, pseudo-classes and combinators. The body is the same as a class body: declarations with tokens, nested rules with `&`, queries and `use`.

<!-- check -->
```scss
tokens Space: length { sm = 8px; md = 16px; }
tokens Text {
  family: any = system-ui, sans-serif;
  leading: number = 1.5;
  tight: number = 1.2;
  large: length = 1.125rem;
}

global {
  *, *::before, *::after {
    box-sizing: border-box;
  }

  body {
    margin: 0;
    font-family: Text.family;
    line-height: Text.leading;
    @media (width >= 960px) {
      font-size: Text.large;
    }
  }

  h1, h2, h3 {
    margin-block: Space.md Space.sm;
    line-height: Text.tight;
  }

  a {
    &:hover { text-decoration-thickness: 2px; }
  }
}
```

```css
*, *::before, *::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: system-ui, sans-serif;
  line-height: 1.5;
}

@media (width >= 960px) {
  body {
    font-size: 1.125rem;
  }
}

h1, h2, h3 {
  margin-block: 16px 8px;
  line-height: 1.2;
}

a:hover {
  text-decoration-thickness: 2px;
}
```

In a nested rule, `&` stands for the global rule's selectors, as it stands for the class in a class.

## Where they go in the output

Global rules come after the themes and before the classes, in the order they are written. With [imports](imports.md), the global rules of imported files come first, so a `reset.tss` imported at the top of the entry file is output first.

Element selectors are less specific than classes, so a class always wins over a global rule for the same element.

## Checks

Declarations, selectors and queries are checked as in classes: unknown properties, values of the wrong type, unknown pseudo-classes, and the hints about [hard-coded values](type-checking.md#token-recommendations).

Two checks are specific to global rules:

<!-- check -->
```scss
class Card { padding: 8px; }

global {
  main .card { margin: 0; }
  &:hover { color: red; }
}
```

```text
1:23 warning Hard-coded spacing "8px" in padding. Consider a length token.
4:3 error ".card" is the class "Card": style it in the class, so its checks and types apply.
5:3 error "&" stands for the class in a nested rule, and a global rule has none: write the selector in full, like ":hover".
5:20 warning Hard-coded color "red" in color. Consider a color token.
```

Class names that are not TSS classes are allowed, for markup you don't control: `global { .prose p { … } }`. Variants and fields belong to classes, so global rules can't have them.
