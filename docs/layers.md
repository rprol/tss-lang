---
title: Cascade layers
parent: Language
nav_order: 9.5
---

# Cascade layers
{: .no_toc }

`@layer` sorts styles into named groups whose order decides which wins, whatever their specificity. TSS asks for the order once and checks every layer against it.
{: .fs-5 .fw-300 }

1. TOC
{:toc}

## Declaring the order

Write the order once, with every layer; later layers win over earlier ones. Then put classes, global blocks and loops in `@layer` blocks:

<!-- check -->
```scss
@layer reset, base, components, utilities;

tokens Space: length { sm = 8px; md = 16px; }

@layer reset {
  global {
    *, *::before, *::after { box-sizing: border-box; }
  }
}

@layer components {
  class Button { padding: Space.sm Space.md; }
}

@layer utilities {
  class Hidden { display: none; }
}
```

```css
@layer reset, base, components, utilities;

@layer reset {
  *, *::before, *::after {
    box-sizing: border-box;
  }
}

@layer components {
  .button {
    padding: 8px 16px;
  }
}

@layer utilities {
  .hidden {
    display: none;
  }
}
```

`.hidden` wins over `.button` even if a later rule were more specific, because `utilities` comes after `components` in the order.

The order is output first, so it applies however the files and blocks are arranged. A layer can have several blocks, in one file or in several: they are output as one block per layer, where the layer first appears.

## Layers and imports

The order can live in its own file that the others import, so every file uses the same layers:

```scss
// layers.tss
@layer reset, base, components, utilities;
```

```scss
// buttons.tss
import "layers.tss";

@layer components {
  class Button { … }
}
```

Classes in layers are ordinary classes: other files and layers can `extends` them, and the `.d.ts` types include them.

## Styles outside layers

Styles that are in no layer win over every layer. That is how CSS works, and it is useful for overrides; but a class left outside by mistake beats every component. Put everything in layers, or keep outside only what should always win.
{: .warning }

Themes, `@keyframes` and `@font-face` are never in a layer: they define values and names, not rules that compete.

## Checks

<!-- check -->
```scss
@layer base, components, base;
@layer componets {
  class Card { margin: 0; }
}
```

```text
1:8 error Layer "base" is listed twice in the layer order.
2:8 error Layer "componets" is not in the layer order "@layer base, components, base;". Did you mean "components"?
```

| Message | What to do |
|:--|:--|
| `Declare the order of the layers first, at the top of the file: "@layer components;". …` | Add the order statement, with every layer. |
| `Layer "x" is not in the layer order "@layer …;". Add it there.` | Add the layer to the order, or fix its name. |
| `The layer order is already declared on line 1: declare it once, with every layer.` | Keep a single order statement, also across imported files. |
| `Layer "base" is listed twice in the layer order.` | Remove the repeat. |
