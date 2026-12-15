grammar Tss

entry Stylesheet:
    imports+=Import* elements+=TopElement*;

Import:
    'import' path=QUOTED ';';

TopElement:
    TokenGroup | StyleClass | Interface | Theme | TypeAlias | LetDecl | FnDecl | Mixin | ForLoop | GlobalBlock | Keyframes | FontFace | LayerOrder | LayerBlock;

// ---------------------------------------------------------------- tokens

TokenGroup:
    'tokens' name=IDENT (':' type=PrimitiveType)? '{' tokens+=TokenDef* '}';

TokenDef:
    name=Name (':' type=PrimitiveType)? '=' value=Value ';';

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
    default?='default'? dark?='dark'? 'theme' name=IDENT 'implements' interface=[Interface:IDENT]
    '{' members+=ThemeMember* '}';

ThemeMember:
    name=Name (':' type=PrimitiveType)? '=' value=Value ';';

TypeAlias:
    'type' name=IDENT '=' options+=QUOTED ('|' options+=QUOTED)* ';';

// ---------------------------------------------------------------- classes

StyleClass:
    'class' (name=IDENT | template=TEMPLATE)
    ('extends' parent=[StyleClass:IDENT])?
    ('implements' interfaces+=[Interface:IDENT] (',' interfaces+=[Interface:IDENT])*)?
    '{' members+=ClassMember* '}';

ClassMember:
    Declaration | Variants | Fields | NestedRule | MediaRule | ContainerRule | SupportsRule | UseMixin;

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

// ---------------------------------------------------------------- global rules

// Base styles for elements: `global { body { … } h1, h2 { … } }`.
GlobalBlock:
    'global' '{' rules+=GlobalRule* '}';

GlobalRule:
    selectors+=GlobalSelector (',' selectors+=GlobalSelector)* '{' members+=ClassMember* '}';

GlobalSelector returns string:
    SelectorPart+;

// ---------------------------------------------------------------- cascade layers

// `@layer reset, base, components;` declares the order once; later layers win.
LayerOrder:
    '@layer' names+=IDENT (',' names+=IDENT)* ';';

LayerBlock:
    '@layer' name=IDENT '{' elements+=LayerElement* '}';

LayerElement:
    StyleClass | GlobalBlock | ForLoop;

// ---------------------------------------------------------------- animations and fonts

Keyframes:
    '@keyframes' name=IDENT '{' frames+=Keyframe* '}';

// `from`, `to` or a percentage; checked by the validator.
Keyframe:
    stops+=KeyframeStop (',' stops+=KeyframeStop)* '{' declarations+=Declaration* '}';

KeyframeStop returns string:
    Name | DIMENSION;

FontFace:
    {infer FontFace} '@font-face' '{' declarations+=Declaration* '}';

// ---------------------------------------------------------------- media

MediaRule:
    '@media' query=MediaQuery '{' members+=ClassMember* '}';

// `@container card (width >= 400px)`: an optional container name, then the conditions.
ContainerRule:
    '@container' query=MediaQuery '{' members+=ClassMember* '}';

SupportsRule:
    '@supports' query=MediaQuery '{' members+=ClassMember* '}';

type AtRule = MediaRule | ContainerRule | SupportsRule;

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

// ---------------------------------------------------------------- fields

// Typed values passed from markup as custom properties: `style="--progress-value: 40%"`.
Fields:
    'fields' '{' fields+=Field* '}';

Field:
    name=Name ':' type=PrimitiveType ('=' default=Value)? ';';

Declaration:
    property=Name ':' value=Value important?='!important'? ';';

// ---------------------------------------------------------------- values

Value:
    parts+=ValuePart+;

// `rem(24)` could also read as `rem` followed by `(24)`: the call comes first and wins.
ValuePart:
    TokenRef | FunctionCall | IndexRef | NumberLit | ColorLit | StringLit | Ident | ParenExpr | Separator | Operator;

ParenExpr:
    '(' expr=Expression ')';

IndexRef:
    name=Name '[' index=Expression ']';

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

// ---------------------------------------------------------------- programming

LetDecl:
    'let' name=IDENT (':' type=TypeExpr)? '=' value=Expression ';';

FnDecl:
    'function' name=IDENT '(' (params+=Param (',' params+=Param)*)? ')' (':' returnType=TypeExpr)? '=>' body=Expression ';';

Param:
    name=IDENT (':' type=TypeExpr)? ('=' default=Expression)?;

Mixin:
    'mixin' name=IDENT ('(' (params+=Param (',' params+=Param)*)? ')')? '{' members+=ClassMember* '}';

UseMixin:
    'use' mixin=[Mixin:IDENT] ('(' (args+=Expression (',' args+=Expression)*)? ')')? ';';

ForLoop:
    'for' ('(' key=IDENT ',' value=IDENT ')' | value=IDENT) 'in' source=ForSource '{' body+=LoopElement* '}';

LoopElement:
    StyleClass | ForLoop;

ForSource:
    from=Expression (op=('..' | '..=') to=Expression)?;

TypeExpr:
    options+=QUOTED ('|' options+=QUOTED)*
    | (primitive=PrimitiveType | alias=[TypeAlias:IDENT]) ('[' array?=']')?;

// ---------------------------------------------------------------- expressions

Expression:
    IfExpr | Comparison;

IfExpr:
    'if' condition=Comparison '{' then=Expression '}' 'else' (elseIf=IfExpr | '{' else=Expression '}');

Comparison infers Expression:
    Additive ({infer BinaryExpr.left=current} op=('==' | '!=' | '>=' | '<=' | '>' | '<') right=Additive)?;

Additive infers Expression:
    Multiplicative ({infer BinaryExpr.left=current} op=('+' | '-') right=Multiplicative)*;

Multiplicative infers Expression:
    Unary ({infer BinaryExpr.left=current} op=('*' | '/') right=Unary)*;

Unary infers Expression:
    {infer NegExpr} '-' operand=Unary | Primary;

Primary infers Expression:
    '(' Expression ')' | ArrayExpr | NumberLit | ColorLit | StringLit | TokenRef | CallExpr | NameExpr;

ArrayExpr:
    '[' (items+=Expression (',' items+=Expression)*)? ']';

CallExpr:
    name=Name '(' (args+=Expression (',' args+=Expression)*)? ')';

NameExpr:
    name=Name ('[' index=Expression ']')?;

// ---------------------------------------------------------------- names

QualifiedName returns string:
    Name '.' Name;

// Keywords are valid names too, so `color` works as a property or token name.
Name returns string:
    IDENT | PrimitiveType | 'tokens' | 'class' | 'extends' | 'implements' | 'interface'
    | 'theme' | 'default' | 'dark' | 'type' | 'variants' | 'fields' | 'global';

// ---------------------------------------------------------------- terminals

hidden terminal WS: /\s+/;
hidden terminal ML_COMMENT: /\/\*[\s\S]*?\*\//;
hidden terminal SL_COMMENT: /\/\/[^\n\r]*/;

terminal TEMPLATE: /`[^`]*`/;
terminal HEX: /#[0-9a-fA-F]+/;
terminal DIMENSION: /[+-]?(\d+(\.\d+)?|\.\d+)([a-zA-Z]+|%)?/;
terminal IDENT: /-{0,2}[_a-zA-Z][\w-]*/;
// Not called STRING: Langium's default value converter strips the quotes of STRING.
terminal QUOTED: /"(\\.|[^"\\\r\n])*"|'(\\.|[^'\\\r\n])*'/;
