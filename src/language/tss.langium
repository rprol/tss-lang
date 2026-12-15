grammar Tss

entry Stylesheet:
    elements+=TopElement*;

TopElement:
    TokenGroup | StyleClass;

// ---------------------------------------------------------------- tokens

TokenGroup:
    'tokens' name=IDENT '{' tokens+=TokenDef* '}';

TokenDef:
    name=Name ':' type=PrimitiveType '=' value=Value ';';

PrimitiveType returns string:
    'color' | 'length' | 'number' | 'percentage' | 'time' | 'string' | 'any';

type ValueSymbol = TokenDef;

// ---------------------------------------------------------------- classes

StyleClass:
    'class' name=IDENT
    ('extends' parent=[StyleClass:IDENT])?
    '{' members+=ClassMember* '}';

ClassMember:
    Declaration;

Declaration:
    property=Name ':' value=Value important?='!important'? ';';

// ---------------------------------------------------------------- values

Value:
    parts+=ValuePart+;

ValuePart:
    TokenRef | FunctionCall | NumberLit | ColorLit | StringLit | Ident | Separator | Operator;

TokenRef:
    ref=[ValueSymbol:QualifiedName];

FunctionCall:
    name=Name '(' args=Value? ')';

NumberLit:
    value=DIMENSION;

ColorLit:
    value=HEX;

StringLit:
    value=QUOTED;

Ident:
    name=Name;

Separator:
    sep=(',' | '/');

Operator:
    op=('*' | '+' | '-');

// ---------------------------------------------------------------- names

QualifiedName returns string:
    Name '.' Name;

// Keywords are valid names too, so `color` works as a property or token name.
Name returns string:
    IDENT | PrimitiveType | 'tokens' | 'class' | 'extends';

// ---------------------------------------------------------------- terminals

hidden terminal WS: /\s+/;
hidden terminal ML_COMMENT: /\/\*[\s\S]*?\*\//;
hidden terminal SL_COMMENT: /\/\/[^\n\r]*/;

terminal HEX: /#[0-9a-fA-F]+/;
terminal DIMENSION: /[+-]?(\d+(\.\d+)?|\.\d+)([a-zA-Z]+|%)?/;
terminal IDENT: /-{0,2}[_a-zA-Z][\w-]*/;
// Not called STRING: Langium's default value converter strips the quotes of STRING.
terminal QUOTED: /"(\\.|[^"\\\r\n])*"|'(\\.|[^'\\\r\n])*'/;
