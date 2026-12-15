#!/usr/bin/env node
/**
 * Generates the VS Code TextMate grammar, editors/vscode/syntaxes/tss.tmLanguage.json.
 * Edit this file, never the JSON, then run `npm run grammar:textmate`.
 * tests/grammar.test.ts checks the result and that the JSON is up to date.
 *
 * The patterns are Oniguruma regular expressions, written with String.raw so
 * backslashes stay as they are.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const OUT = fileURLToPath(new URL('../editors/vscode/syntaxes/tss.tmLanguage.json', import.meta.url));

/** A feature test in parentheses, `(width >= 600px)` or `(display: grid)`, with its name scoped as `nameScope`. */
const featureParens = nameScope => ({
  name: 'meta.media-feature.tss',
  begin: String.raw`\(`,
  end: String.raw`\)`,
  beginCaptures: { '0': { name: 'punctuation.definition.parameters.begin.tss' } },
  endCaptures: { '0': { name: 'punctuation.definition.parameters.end.tss' } },
  patterns: [
    { match: String.raw`\G\s*([a-zA-Z-]+)`, captures: { '1': { name: nameScope } } },
    { name: 'keyword.operator.comparison.tss', match: '>=|<=|<|>|=' },
    { name: 'punctuation.separator.key-value.tss', match: ':' },
    ...inc('value')
  ]
});

/** References to repository rules: inc('comments') → [{ include: '#comments' }]. */
const inc = (...names) => names.map(n => ({ include: '#' + n }));

const NAME = String.raw`[A-Za-z_][\w-]*`;
const PNAME = String.raw`-{0,2}[A-Za-z_][\w-]*`;
const TYPES = String.raw`\b(color|length|number|percentage|time|string|any)\b`;
export const grammar = {
  $schema: 'https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json',
  name: 'TSS',
  scopeName: 'source.tss',
  fileTypes: ['tss'],
  patterns: inc('comments', 'import', 'tokens-block', 'interface-block', 'theme-block', 'type-alias', 'let', 'function', 'mixin', 'class', 'for', 'global-block', 'keyframes', 'font-face', 'layer'),
  repository: {
    comments: {
      patterns: [
        { name: 'comment.line.double-slash.tss', match: '//.*$' },
        {
          name: 'comment.block.tss',
          begin: String.raw`/\*`,
          end: String.raw`\*/`,
          beginCaptures: { '0': { name: 'punctuation.definition.comment.tss' } },
          endCaptures: { '0': { name: 'punctuation.definition.comment.tss' } }
        }
      ]
    },
    strings: {
      patterns: [
        {
          name: 'string.quoted.double.tss',
          begin: '"',
          end: '"|$',
          patterns: [{ name: 'constant.character.escape.tss', match: String.raw`\\.` }]
        },
        {
          name: 'string.quoted.single.tss',
          begin: '\'',
          end: '\'|$',
          patterns: [{ name: 'constant.character.escape.tss', match: String.raw`\\.` }]
        }
      ]
    },
    numbers: {
      match: String.raw`(?<![\w-])([+-]?(?:\d+(?:\.\d+)?|\.\d+))([a-zA-Z]+|%)?`,
      captures: { '1': { name: 'constant.numeric.tss' }, '2': { name: 'keyword.other.unit.tss' } }
    },
    hex: { name: 'constant.other.color.rgb-value.hex.tss', match: String.raw`#[0-9a-fA-F]{3,8}\b` },
    types: {
      patterns: [
        { name: 'support.type.primitive.tss', match: TYPES },
        { name: 'entity.name.type.tss', match: String.raw`\b[A-Z][\w-]*\b` },
        { name: 'punctuation.definition.array.tss', match: String.raw`\[\]` }
      ]
    },
    'token-ref': {
      match: String.raw`\b([A-Za-z_][\w-]*)(\.)(-?[A-Za-z_][\w-]*)`,
      captures: {
        '1': { name: 'entity.name.type.token-group.tss' },
        '2': { name: 'punctuation.accessor.tss' },
        '3': { name: 'variable.other.property.tss' }
      }
    },
    'function-call': {
      begin: String.raw`(-?[A-Za-z_][\w-]*)(\()`,
      end: String.raw`\)`,
      beginCaptures: { '1': { name: 'support.function.tss' }, '2': { name: 'punctuation.section.arguments.begin.tss' } },
      endCaptures: { '0': { name: 'punctuation.section.arguments.end.tss' } },
      patterns: inc('expression')
    },
    paren: {
      begin: String.raw`\(`,
      end: String.raw`\)`,
      beginCaptures: { '0': { name: 'punctuation.section.parens.begin.tss' } },
      endCaptures: { '0': { name: 'punctuation.section.parens.end.tss' } },
      patterns: inc('expression')
    },
    brackets: {
      begin: String.raw`\[`,
      end: String.raw`\]`,
      beginCaptures: { '0': { name: 'punctuation.section.brackets.begin.tss' } },
      endCaptures: { '0': { name: 'punctuation.section.brackets.end.tss' } },
      patterns: inc('expression')
    },
    braces: {
      begin: String.raw`\{`,
      end: String.raw`\}`,
      beginCaptures: { '0': { name: 'punctuation.section.block.begin.tss' } },
      endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
      patterns: inc('expression')
    },
    operators: {
      patterns: [
        { name: 'keyword.operator.range.tss', match: String.raw`\.\.=?` },
        { name: 'keyword.operator.comparison.tss', match: '==|!=|>=|<=|<|>' },
        { name: 'keyword.operator.arrow.tss', match: '=>' },
        { name: 'keyword.operator.assignment.tss', match: '=' },
        { name: 'keyword.operator.arithmetic.tss', match: String.raw`[*/+]|(?<=\s)-(?=\s)` },
        { name: 'keyword.operator.union.tss', match: String.raw`\|` }
      ]
    },
    punctuation: {
      patterns: [
        { name: 'punctuation.separator.comma.tss', match: ',' },
        { name: 'punctuation.separator.key-value.tss', match: ':' },
        { name: 'punctuation.terminator.tss', match: ';' }
      ]
    },
    important: { name: 'keyword.other.important.tss', match: String.raw`!important\b` },
    identifier: { name: 'support.constant.property-value.tss', match: PNAME },
    value: {
      patterns: inc('comments', 'strings', 'hex', 'numbers', 'important', 'token-ref', 'function-call', 'paren', 'brackets', 'operators', 'punctuation', 'identifier')
    },
    expression: {
      patterns: [
        { name: 'keyword.control.conditional.tss', match: String.raw`\b(if|else)\b` },
        { name: 'constant.language.boolean.tss', match: String.raw`\b(true|false)\b` },
        ...inc('comments', 'strings', 'hex', 'numbers', 'token-ref', 'function-call', 'paren', 'brackets', 'braces', 'operators', 'punctuation', 'identifier')
      ]
    },
    'template-name': {
      name: 'string.template.tss',
      begin: '`',
      end: '`',
      beginCaptures: { '0': { name: 'punctuation.definition.string.template.begin.tss' } },
      endCaptures: { '0': { name: 'punctuation.definition.string.template.end.tss' } },
      patterns: [
        {
          name: 'meta.template.expression.tss',
          begin: String.raw`\$\{`,
          end: String.raw`\}`,
          beginCaptures: { '0': { name: 'punctuation.definition.template-expression.begin.tss' } },
          endCaptures: { '0': { name: 'punctuation.definition.template-expression.end.tss' } },
          patterns: [{ name: 'variable.other.readwrite.tss', match: NAME }]
        }
      ]
    },
    // ------------------------------------------------------------ top level
    'tokens-block': {
      name: 'meta.tokens.tss',
      begin: String.raw`\b(tokens)\s+(` + NAME + String.raw`)\s*(?:(:)\s*(` + NAME + String.raw`)\s*)?(\{)`,
      end: String.raw`\}`,
      beginCaptures: {
        '1': { name: 'storage.type.tokens.tss' },
        '2': { name: 'entity.name.type.token-group.tss' },
        '3': { name: 'punctuation.separator.type.tss' },
        '4': { name: 'support.type.primitive.tss' },
        '5': { name: 'punctuation.section.block.begin.tss' }
      },
      endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
      patterns: [
        ...inc('comments'),
        {
          name: 'meta.token.tss',
          begin: '(' + PNAME + String.raw`)\s*(?:(:)\s*(` + NAME + String.raw`)\s*)?(=)`,
          end: String.raw`;|(?=\})`,
          beginCaptures: {
            '1': { name: 'variable.other.constant.tss' },
            '2': { name: 'punctuation.separator.key-value.tss' },
            '3': { name: 'support.type.primitive.tss' },
            '4': { name: 'keyword.operator.assignment.tss' }
          },
          endCaptures: { '0': { name: 'punctuation.terminator.tss' } },
          patterns: inc('value')
        }
      ]
    },
    'interface-block': {
      name: 'meta.interface.tss',
      begin: String.raw`\b(interface)\s+(` + NAME + String.raw`)\s*(\{)`,
      end: String.raw`\}`,
      beginCaptures: {
        '1': { name: 'storage.type.interface.tss' },
        '2': { name: 'entity.name.type.interface.tss' },
        '3': { name: 'punctuation.section.block.begin.tss' }
      },
      endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
      patterns: [
        ...inc('comments'),
        {
          match: '(' + PNAME + String.raw`)\s*(:)\s*(` + NAME + String.raw`)\s*(;)`,
          captures: {
            '1': { name: 'variable.other.property.tss' },
            '2': { name: 'punctuation.separator.key-value.tss' },
            '3': { patterns: inc('types') },
            '4': { name: 'punctuation.terminator.tss' }
          }
        }
      ]
    },
    'theme-block': {
      name: 'meta.theme.tss',
      begin: String.raw`\b(?:(default)\s+)?(?:(dark)\s+)?(theme)\s+(` + NAME + String.raw`)\s+(implements)\s+(` + NAME + String.raw`)\s*(\{)`,
      end: String.raw`\}`,
      beginCaptures: {
        '1': { name: 'storage.modifier.default.tss' },
        '2': { name: 'storage.modifier.dark.tss' },
        '3': { name: 'storage.type.theme.tss' },
        '4': { name: 'entity.name.type.theme.tss' },
        '5': { name: 'storage.modifier.implements.tss' },
        '6': { name: 'entity.other.inherited-class.tss' },
        '7': { name: 'punctuation.section.block.begin.tss' }
      },
      endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
      patterns: [
        ...inc('comments'),
        {
          name: 'meta.theme-member.tss',
          begin: '(' + PNAME + String.raw`)\s*(?:(:)\s*(` + NAME + String.raw`)\s*)?(=)`,
          end: String.raw`;|(?=\})`,
          beginCaptures: {
            '1': { name: 'variable.other.property.tss' },
            '2': { name: 'punctuation.separator.key-value.tss' },
            '3': { name: 'support.type.primitive.tss' },
            '4': { name: 'keyword.operator.assignment.tss' }
          },
          endCaptures: { '0': { name: 'punctuation.terminator.tss' } },
          patterns: inc('value')
        }
      ]
    },
    'type-alias': {
      name: 'meta.type-alias.tss',
      begin: String.raw`\b(type)\s+(` + NAME + String.raw`)\s*(=)`,
      end: ';',
      beginCaptures: {
        '1': { name: 'storage.type.type.tss' },
        '2': { name: 'entity.name.type.alias.tss' },
        '3': { name: 'keyword.operator.assignment.tss' }
      },
      endCaptures: { '0': { name: 'punctuation.terminator.tss' } },
      patterns: inc('comments', 'strings', 'operators')
    },
    'type-annotation': {
      begin: '(:)',
      end: String.raw`(?==|=>|,|\)|;)`,
      beginCaptures: { '1': { name: 'punctuation.separator.type.tss' } },
      patterns: inc('comments', 'strings', 'types', 'operators')
    },
    import: {
      name: 'meta.import.tss',
      begin: String.raw`\b(import)\b`,
      end: ';',
      beginCaptures: { '1': { name: 'keyword.control.import.tss' } },
      endCaptures: { '0': { name: 'punctuation.terminator.tss' } },
      patterns: [
        { name: 'string.quoted.double.path.tss', match: '"[^"]*"' },
        { name: 'string.quoted.single.path.tss', match: "'[^']*'" }
      ]
    },
    let: {
      name: 'meta.let.tss',
      begin: String.raw`\b(let)\s+(` + NAME + ')',
      end: ';',
      beginCaptures: { '1': { name: 'storage.type.let.tss' }, '2': { name: 'variable.other.constant.tss' } },
      endCaptures: { '0': { name: 'punctuation.terminator.tss' } },
      patterns: inc('comments', 'type-annotation', 'expression')
    },
    // Only right after the function or mixin name (\G), so parentheses in a body stay expressions.
    params: {
      begin: String.raw`\G\s*(\()`,
      end: String.raw`\)`,
      beginCaptures: { '1': { name: 'punctuation.definition.parameters.begin.tss' } },
      endCaptures: { '0': { name: 'punctuation.definition.parameters.end.tss' } },
      patterns: [
        ...inc('comments'),
        { name: 'variable.parameter.tss', match: String.raw`(?<=\(|,)\s*` + NAME },
        {
          begin: '(:)',
          end: String.raw`(?==|,|\))`,
          beginCaptures: { '1': { name: 'punctuation.separator.type.tss' } },
          patterns: inc('strings', 'types', 'operators')
        },
        {
          begin: '(=)',
          end: String.raw`(?=,|\))`,
          beginCaptures: { '1': { name: 'keyword.operator.assignment.tss' } },
          patterns: inc('expression')
        },
        { name: 'punctuation.separator.parameter.tss', match: ',' }
      ]
    },
    function: {
      name: 'meta.function.tss',
      begin: String.raw`\b(function)\s+(` + NAME + ')',
      end: ';',
      beginCaptures: { '1': { name: 'storage.type.function.tss' }, '2': { name: 'entity.name.function.tss' } },
      endCaptures: { '0': { name: 'punctuation.terminator.tss' } },
      patterns: [
        ...inc('comments', 'params'),
        {
          begin: '(:)',
          end: '(?==>)',
          beginCaptures: { '1': { name: 'punctuation.separator.type.tss' } },
          patterns: inc('strings', 'types', 'operators')
        },
        { name: 'keyword.operator.arrow.tss', match: '=>' },
        ...inc('expression')
      ]
    },
    mixin: {
      name: 'meta.mixin.tss',
      begin: String.raw`\b(mixin)\s+(` + NAME + ')',
      end: String.raw`(?<=\})`,
      beginCaptures: { '1': { name: 'storage.type.mixin.tss' }, '2': { name: 'entity.name.function.mixin.tss' } },
      patterns: inc('comments', 'params', 'class-body')
    },
    class: {
      name: 'meta.class.tss',
      begin: String.raw`\b(class)\s+(?:(` + NAME + ')|(?=`))',
      end: String.raw`(?<=\})`,
      beginCaptures: { '1': { name: 'storage.type.class.tss' }, '2': { name: 'entity.name.type.class.tss' } },
      patterns: [
        ...inc('comments', 'template-name'),
        {
          match: String.raw`\b(extends)\s+(` + NAME + ')',
          captures: { '1': { name: 'storage.modifier.extends.tss' }, '2': { name: 'entity.other.inherited-class.tss' } }
        },
        { match: String.raw`\b(implements)\b`, captures: { '1': { name: 'storage.modifier.implements.tss' } } },
        { name: 'entity.other.inherited-class.tss', match: NAME },
        { name: 'punctuation.separator.comma.tss', match: ',' },
        ...inc('class-body')
      ]
    },
    for: {
      name: 'meta.for.tss',
      begin: String.raw`\b(for)\b`,
      end: String.raw`(?<=\})`,
      beginCaptures: { '1': { name: 'keyword.control.loop.tss' } },
      patterns: [
        ...inc('comments'),
        {
          begin: String.raw`\b(in)\b`,
          end: String.raw`(?=\{)`,
          beginCaptures: { '1': { name: 'keyword.control.in.tss' } },
          patterns: [
            // A bare name is the loop source: a token group or interface, or a let variable.
            { name: 'entity.name.type.token-group.tss', match: String.raw`\b[A-Z][\w-]*\b(?![.(])` },
            { name: 'variable.other.readwrite.tss', match: String.raw`(?<![\w.-])[a-z_][\w-]*\b(?![.(\w-])` },
            ...inc('expression')
          ]
        },
        { name: 'variable.other.readwrite.tss', match: NAME },
        { name: 'punctuation.section.parens.tss', match: '[(),]' },
        {
          name: 'meta.block.tss',
          begin: String.raw`\{`,
          end: String.raw`\}`,
          beginCaptures: { '0': { name: 'punctuation.section.block.begin.tss' } },
          endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
          patterns: inc('comments', 'class', 'for', 'let')
        }
      ]
    },
    // ------------------------------------------------------------ class bodies
    'class-body': {
      name: 'meta.block.tss',
      begin: String.raw`\{`,
      end: String.raw`\}`,
      beginCaptures: { '0': { name: 'punctuation.section.block.begin.tss' } },
      endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
      patterns: inc('class-member')
    },
    'class-member': { patterns: inc('comments', 'variants', 'fields', 'use', 'media', 'container', 'supports', 'nested-rule', 'declaration') },
    declaration: {
      name: 'meta.property.tss',
      begin: '(' + PNAME + String.raw`)\s*(:)(?!:)`,
      end: String.raw`;|(?=\})`,
      beginCaptures: { '1': { name: 'support.type.property-name.tss' }, '2': { name: 'punctuation.separator.key-value.tss' } },
      endCaptures: { '0': { name: 'punctuation.terminator.tss' } },
      patterns: inc('value')
    },
    use: {
      name: 'meta.use.tss',
      begin: String.raw`\b(use)\s+(` + NAME + ')',
      end: String.raw`;|(?=\})`,
      beginCaptures: { '1': { name: 'keyword.other.use.tss' }, '2': { name: 'entity.name.function.mixin.tss' } },
      endCaptures: { '0': { name: 'punctuation.terminator.tss' } },
      patterns: inc('paren', 'comments')
    },
    variants: {
      name: 'meta.variants.tss',
      begin: String.raw`\b(variants)\s*(\{)`,
      end: String.raw`\}`,
      beginCaptures: { '1': { name: 'storage.type.variants.tss' }, '2': { name: 'punctuation.section.block.begin.tss' } },
      endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
      patterns: [
        ...inc('comments'),
        {
          name: 'meta.variant.tss',
          begin: '(' + NAME + String.raw`)\s*(?=[:={])`,
          end: String.raw`(?<=\})`,
          beginCaptures: { '1': { name: 'variable.other.property.variant.tss' } },
          patterns: [
            ...inc('comments', 'strings', 'operators'),
            { name: 'punctuation.separator.type.tss', match: ':' },
            { name: 'entity.name.type.tss', match: NAME },
            {
              name: 'meta.block.tss',
              begin: String.raw`\{`,
              end: String.raw`\}`,
              beginCaptures: { '0': { name: 'punctuation.section.block.begin.tss' } },
              endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
              patterns: [
                ...inc('comments'),
                {
                  name: 'meta.variant-case.tss',
                  begin: '(' + NAME + String.raw`)\s*(\{)`,
                  end: String.raw`\}`,
                  beginCaptures: {
                    '1': { name: 'entity.name.tag.variant-case.tss' },
                    '2': { name: 'punctuation.section.block.begin.tss' }
                  },
                  endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
                  patterns: inc('class-member')
                }
              ]
            }
          ]
        }
      ]
    },
    media: {
      name: 'meta.at-rule.media.tss',
      begin: String.raw`(@media)\b`,
      end: String.raw`(?<=\})`,
      beginCaptures: { '1': { name: 'keyword.control.at-rule.media.tss' } },
      patterns: [
        ...inc('comments'),
        { name: 'keyword.operator.logical.media.tss', match: String.raw`\b(and|not|only|or)\b` },
        { name: 'support.constant.media.tss', match: String.raw`\b(all|screen|print)\b` },
        {
          name: 'meta.media-feature.tss',
          begin: String.raw`\(`,
          end: String.raw`\)`,
          beginCaptures: { '0': { name: 'punctuation.definition.parameters.begin.tss' } },
          endCaptures: { '0': { name: 'punctuation.definition.parameters.end.tss' } },
          patterns: [
            {
              match: String.raw`\G\s*([a-zA-Z-]+)`,
              captures: { '1': { name: 'support.type.property-name.media.tss' } }
            },
            { name: 'keyword.operator.comparison.tss', match: '>=|<=|<|>|=' },
            { name: 'punctuation.separator.key-value.tss', match: ':' },
            ...inc('value')
          ]
        },
        { name: 'punctuation.separator.comma.tss', match: ',' },
        { include: '#class-body' }
      ]
    },
    fields: {
      name: 'meta.fields.tss',
      begin: String.raw`\b(fields)\s*(\{)`,
      end: String.raw`\}`,
      beginCaptures: { '1': { name: 'storage.type.fields.tss' }, '2': { name: 'punctuation.section.block.begin.tss' } },
      endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
      patterns: [
        ...inc('comments'),
        {
          name: 'meta.field.tss',
          begin: '(' + PNAME + String.raw`)\s*(:)\s*(` + NAME + ')',
          end: String.raw`;|(?=\})`,
          beginCaptures: {
            '1': { name: 'variable.other.property.field.tss' },
            '2': { name: 'punctuation.separator.type.tss' },
            '3': { name: 'support.type.primitive.tss' }
          },
          endCaptures: { '0': { name: 'punctuation.terminator.tss' } },
          patterns: [{ name: 'keyword.operator.assignment.tss', match: '=' }, ...inc('value')]
        }
      ]
    },
    container: {
      name: 'meta.at-rule.container.tss',
      begin: String.raw`(@container)\b(?:\s+(?!(?:and|not|or)\b)(` + NAME + '))?',
      end: String.raw`(?<=\})`,
      beginCaptures: { '1': { name: 'keyword.control.at-rule.container.tss' }, '2': { name: 'entity.name.type.container.tss' } },
      patterns: [
        ...inc('comments'),
        { name: 'keyword.operator.logical.container.tss', match: String.raw`\b(and|not|or)\b` },
        featureParens('support.type.property-name.container.tss'),
        { include: '#class-body' }
      ]
    },
    supports: {
      name: 'meta.at-rule.supports.tss',
      begin: String.raw`(@supports)\b`,
      end: String.raw`(?<=\})`,
      beginCaptures: { '1': { name: 'keyword.control.at-rule.supports.tss' } },
      patterns: [
        ...inc('comments'),
        { name: 'keyword.operator.logical.supports.tss', match: String.raw`\b(and|not|or)\b` },
        featureParens('support.type.property-name.tss'),
        { include: '#class-body' }
      ]
    },
    layer: {
      name: 'meta.at-rule.layer.tss',
      begin: String.raw`(@layer)\b`,
      end: String.raw`;|(?<=\})`,
      beginCaptures: { '1': { name: 'keyword.control.at-rule.layer.tss' } },
      endCaptures: { '0': { name: 'punctuation.terminator.tss' } },
      patterns: [
        ...inc('comments'),
        { name: 'entity.name.type.layer.tss', match: NAME },
        { name: 'punctuation.separator.comma.tss', match: ',' },
        {
          name: 'meta.block.tss',
          begin: String.raw`\{`,
          end: String.raw`\}`,
          beginCaptures: { '0': { name: 'punctuation.section.block.begin.tss' } },
          endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
          patterns: inc('comments', 'class', 'for', 'global-block')
        }
      ]
    },
    keyframes: {
      name: 'meta.at-rule.keyframes.tss',
      begin: String.raw`(@keyframes)\s+(` + NAME + ')',
      end: String.raw`(?<=\})`,
      beginCaptures: { '1': { name: 'keyword.control.at-rule.keyframes.tss' }, '2': { name: 'entity.name.function.keyframes.tss' } },
      patterns: [
        ...inc('comments'),
        {
          name: 'meta.block.tss',
          begin: String.raw`\{`,
          end: String.raw`\}`,
          beginCaptures: { '0': { name: 'punctuation.section.block.begin.tss' } },
          endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
          patterns: [
            ...inc('comments'),
            { name: 'entity.other.keyframe-offset.tss', match: String.raw`\b(?:from|to)\b|[+-]?(?:\d+(?:\.\d+)?|\.\d+)%` },
            { name: 'punctuation.separator.comma.tss', match: ',' },
            ...inc('class-body')
          ]
        }
      ]
    },
    'font-face': {
      name: 'meta.at-rule.font-face.tss',
      begin: String.raw`(@font-face)\b`,
      end: String.raw`(?<=\})`,
      beginCaptures: { '1': { name: 'keyword.control.at-rule.font-face.tss' } },
      patterns: inc('comments', 'class-body')
    },
    'global-block': {
      name: 'meta.global.tss',
      begin: String.raw`\b(global)\s*(\{)`,
      end: String.raw`\}`,
      beginCaptures: { '1': { name: 'storage.type.global.tss' }, '2': { name: 'punctuation.section.block.begin.tss' } },
      endCaptures: { '0': { name: 'punctuation.section.block.end.tss' } },
      patterns: [
        ...inc('comments'),
        {
          name: 'meta.selector.tss',
          begin: String.raw`(?=[\w*:.\[#>+~-])`,
          end: String.raw`(?<=\})`,
          patterns: [
            ...inc('comments', 'selector'),
            { name: 'entity.other.attribute-name.id.tss', match: String.raw`#-?[A-Za-z_][\w-]*` },
            { name: 'entity.name.tag.wildcard.tss', match: String.raw`\*` },
            { name: 'entity.name.tag.tss', match: String.raw`-?[A-Za-z_][\w-]*` },
            ...inc('class-body')
          ]
        }
      ]
    },
    'nested-rule': {
      name: 'meta.selector.tss',
      begin: '(?=&)',
      end: String.raw`(?<=\})`,
      patterns: inc('comments', 'selector', 'class-body')
    },
    selector: {
      patterns: [
        { name: 'entity.name.tag.reference.tss', match: '&' },
        { name: 'entity.other.attribute-name.pseudo-element.tss', match: String.raw`::-?[A-Za-z_][\w-]*` },
        { name: 'entity.other.attribute-name.pseudo-class.tss', match: String.raw`:-?[A-Za-z_][\w-]*` },
        { name: 'entity.other.attribute-name.class.tss', match: String.raw`\.-?[A-Za-z_][\w-]*` },
        {
          name: 'meta.attribute-selector.tss',
          begin: String.raw`\[`,
          end: String.raw`\]`,
          beginCaptures: { '0': { name: 'punctuation.definition.entity.begin.tss' } },
          endCaptures: { '0': { name: 'punctuation.definition.entity.end.tss' } },
          patterns: [
            ...inc('strings'),
            { name: 'entity.other.attribute-name.tss', match: String.raw`-?[A-Za-z_][\w-]*` },
            { name: 'keyword.operator.pattern.tss', match: '[~|^$*]?=' }
          ]
        },
        {
          name: 'meta.function.selector.tss',
          begin: String.raw`\(`,
          end: String.raw`\)`,
          beginCaptures: { '0': { name: 'punctuation.section.function.begin.tss' } },
          endCaptures: { '0': { name: 'punctuation.section.function.end.tss' } },
          patterns: [
            ...inc('selector', 'numbers', 'strings'),
            { name: 'support.constant.tss', match: NAME },
            { name: 'keyword.operator.tss', match: '[+-]' }
          ]
        },
        { name: 'keyword.operator.combinator.tss', match: '[>+~]' },
        { name: 'punctuation.separator.list.comma.tss', match: ',' },
        { name: 'entity.name.tag.tss', match: String.raw`(?<![\w-])[a-z][\w-]*` },
        { name: 'entity.name.tag.wildcard.tss', match: String.raw`\*` }
      ]
    }
  }
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(OUT, JSON.stringify(grammar, null, 2) + '\n');
  console.log(`Wrote ${OUT}`);
}
