grammar Tss

entry Stylesheet:
    elements+=TopElement*;

TopElement:
    TokenGroup | StyleClass | Interface | Theme | TypeAlias;

// ---------------------------------------------------------------- tokens

TokenGroup:
    'tokens' name=IDENT '{' tokens+=TokenDef* '}';

TokenDef:
    name=Name ':' type=PrimitiveType '=' value=Value ';';

PrimitiveType returns string:
    'color' | 'length' | 'number' | 'percentage' | 'time' | 'string' | 'any';

type ValueSymbol = TokenDef | InterfaceMember;

// ---------------------------------------------------------------- interfaces, themes, types

Interface:
    'interface' name=IDENT '{' members+=InterfaceMember* '}';

InterfaceMember:
    name=Name ':' type=MemberType ';';

MemberType:
    primitive=PrimitiveType | group=[Groupish:IDENT];

type Groupish = TokenGroup | Interface;

Theme:
    default?='default'? 'theme' name=IDENT 'implements' interface=[Interface:IDENT]
    '{' members+=ThemeMember* '}';

ThemeMember:
    name=Name (':' type=PrimitiveType)? '=' value=Value ';';

TypeAlias:
    'type' name=IDENT '=' options+=QUOTED ('|' options+=QUOTED)* ';';

// ---------------------------------------------------------------- classes

StyleClass:
    'class' name=IDENT
    ('extends' parent=[StyleClass:IDENT])?
    ('implements' interfaces+=[Interface:IDENT] (',' interfaces+=[Interface:IDENT])*)?
    '{' members+=ClassMember* '}';

ClassMember:
    Declaration | Variants | NestedRule | MediaRule;

// ---------------------------------------------------------------- states and nesting

// The selector text is read from the CST, where whitespace is kept (`& .x` is not `&.x`).
NestedRule:
    selectors+=Selector (',' selectors+=Selector)* '{' members+=ClassMember* '}';

Selector returns string:
    '&' SelectorPart*;

SelectorPart returns string:
    '&' | '.' | ':' | '::' | '>' | '+' | '~' | '*' | '|' | '-' | '[' | ']'
    | '=' | '^=' | '$=' | '*=' | '~=' | '|='
    | Name | DIMENSION | QUOTED
    | '(' (SelectorPart | ',')* ')';

// ---------------------------------------------------------------- media

MediaRule:
    '@media' query=MediaQuery '{' members+=ClassMember* '}';

MediaQuery:
    parts+=MediaPart+;

MediaPart:
    MediaFeature | MediaWord | MediaComma;

MediaFeature:
    '(' name=Name (op=(':' | '>=' | '<=' | '>' | '<' | '=') value=Value)? ')';

MediaWord:
    word=Name;

MediaComma:
    {infer MediaComma} ',';

// ---------------------------------------------------------------- variants

Variants:
    'variants' '{' axes+=VariantAxis* '}';

VariantAxis:
    name=Name
    (':' (alias=[TypeAlias:IDENT] | options+=QUOTED ('|' options+=QUOTED)*))?
    ('=' default=QUOTED)?
    '{' cases+=VariantCase* '}';

VariantCase:
    name=Name '{' members+=ClassMember* '}';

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
    IDENT | PrimitiveType | 'tokens' | 'class' | 'extends' | 'implements' | 'interface'
    | 'theme' | 'default' | 'type' | 'variants';

// ---------------------------------------------------------------- terminals

hidden terminal WS: /\s+/;
hidden terminal ML_COMMENT: /\/\*[\s\S]*?\*\//;
hidden terminal SL_COMMENT: /\/\/[^\n\r]*/;

terminal HEX: /#[0-9a-fA-F]+/;
terminal DIMENSION: /[+-]?(\d+(\.\d+)?|\.\d+)([a-zA-Z]+|%)?/;
terminal IDENT: /-{0,2}[_a-zA-Z][\w-]*/;
// Not called STRING: Langium's default value converter strips the quotes of STRING.
terminal QUOTED: /"(\\.|[^"\\\r\n])*"|'(\\.|[^'\\\r\n])*'/;
