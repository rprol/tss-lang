/**
 * What TSS knows about CSS beyond css-tree: property helpers,
 * pseudo-classes, pseudo-elements and media features.
 */
import * as csstree from 'css-tree';

const VENDOR = /^-(webkit|moz|ms|o)-/;

let propertyNameCache: string[] | undefined;
export function propertyNames(): string[] {
    propertyNameCache ??= Object.keys((csstree.lexer as unknown as { properties: object }).properties).filter(p => !p.startsWith('-'));
    return propertyNameCache;
}

export function isKnownProperty(name: string): boolean {
    if (name.startsWith('--')) return true;
    const lexer = csstree.lexer as unknown as { getProperty(name: string): unknown };
    return !!lexer.getProperty(name.toLowerCase()) || !!lexer.getProperty(name.toLowerCase().replace(VENDOR, ''));
}

const propertyCache = new Map<string, boolean>();

/** Does the CSS value text match the property's grammar? */
export function propertyAccepts(property: string, value: string): boolean {
    if (property.startsWith('--')) return true;
    const key = property + '\u0000' + value;
    let result = propertyCache.get(key);
    if (result === undefined) {
        try {
            const ast = csstree.parse(value, { context: 'value' });
            const match = csstree.lexer.matchProperty(property.toLowerCase(), ast);
            result = !!match.matched;
        } catch {
            result = false;
        }
        propertyCache.set(key, result);
    }
    return result;
}

/** Values with var() can't be checked: they pass through. */
export const hasCssVariable = (value: string) => /\bvar\(/i.test(value);

// ---------------------------------------------------------------- selectors

export const PSEUDO_CLASSES = new Set([
    'active', 'any-link', 'autofill', 'blank', 'checked', 'current', 'default', 'defined', 'dir', 'disabled',
    'empty', 'enabled', 'first', 'first-child', 'first-of-type', 'focus', 'focus-visible', 'focus-within',
    'fullscreen', 'future', 'has', 'host', 'host-context', 'hover', 'in-range', 'indeterminate', 'invalid', 'is',
    'lang', 'last-child', 'last-of-type', 'left', 'link', 'local-link', 'modal', 'not', 'nth-child', 'nth-col',
    'nth-last-child', 'nth-last-col', 'nth-last-of-type', 'nth-of-type', 'only-child', 'only-of-type', 'open',
    'optional', 'out-of-range', 'past', 'paused', 'picture-in-picture', 'placeholder-shown', 'playing',
    'popover-open', 'read-only', 'read-write', 'required', 'right', 'root', 'scope', 'state', 'target',
    'target-within', 'user-invalid', 'user-valid', 'valid', 'visited', 'where', 'closed', 'muted', 'volume-locked',
    'seeking', 'stalled', 'buffering', 'has-slotted', 'active-view-transition', 'active-view-transition-type'
]);

export const PSEUDO_ELEMENTS = new Set([
    'after', 'backdrop', 'before', 'checkmark', 'column', 'cue', 'details-content', 'file-selector-button',
    'first-letter', 'first-line', 'grammar-error', 'highlight', 'marker', 'part', 'picker', 'picker-icon',
    'placeholder', 'scroll-button', 'scroll-marker', 'scroll-marker-group', 'selection', 'slotted',
    'spelling-error', 'target-text', 'view-transition', 'view-transition-group', 'view-transition-image-pair',
    'view-transition-new', 'view-transition-old'
]);

/** Pseudo-elements that CSS 2 wrote with one colon; still accepted. */
export const LEGACY_PSEUDO_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter']);

export interface PseudoUse {
    name: string;
    double: boolean;
}

/** `:name` and `::name` in a selector, ignoring text in quotes and [...]. */
export function pseudosIn(selector: string): PseudoUse[] {
    const out: PseudoUse[] = [];
    let quote = '';
    let bracket = 0;
    for (let i = 0; i < selector.length; i++) {
        const ch = selector[i];
        if (quote) {
            if (ch === '\\') i++;
            else if (ch === quote) quote = '';
            continue;
        }
        if (ch === '"' || ch === "'") quote = ch;
        else if (ch === '[') bracket++;
        else if (ch === ']') bracket--;
        else if (ch === ':' && bracket === 0) {
            const double = selector[i + 1] === ':';
            const m = /^-?-?[_a-zA-Z][\w-]*/.exec(selector.slice(i + (double ? 2 : 1)));
            if (m) out.push({ name: m[0], double });
            if (double) i++;
        }
    }
    return out;
}

// ---------------------------------------------------------------- media

export type MediaValueType = 'length' | 'ratio' | 'resolution' | 'integer';

export const RANGE_FEATURES: Record<string, MediaValueType> = {
    'width': 'length',
    'height': 'length',
    'inline-size': 'length',
    'block-size': 'length',
    'device-width': 'length',
    'device-height': 'length',
    'aspect-ratio': 'ratio',
    'device-aspect-ratio': 'ratio',
    'resolution': 'resolution',
    'color': 'integer',
    'color-index': 'integer',
    'monochrome': 'integer'
};

export const DISCRETE_FEATURES: Record<string, string[]> = {
    'orientation': ['portrait', 'landscape'],
    'prefers-color-scheme': ['light', 'dark'],
    'prefers-reduced-motion': ['no-preference', 'reduce'],
    'prefers-reduced-transparency': ['no-preference', 'reduce'],
    'prefers-reduced-data': ['no-preference', 'reduce'],
    'prefers-contrast': ['no-preference', 'more', 'less', 'custom'],
    'forced-colors': ['none', 'active'],
    'inverted-colors': ['none', 'inverted'],
    'hover': ['none', 'hover'],
    'any-hover': ['none', 'hover'],
    'pointer': ['none', 'coarse', 'fine'],
    'any-pointer': ['none', 'coarse', 'fine'],
    'display-mode': ['browser', 'fullscreen', 'minimal-ui', 'picture-in-picture', 'standalone', 'window-controls-overlay'],
    'color-gamut': ['srgb', 'p3', 'rec2020'],
    'dynamic-range': ['standard', 'high'],
    'video-dynamic-range': ['standard', 'high'],
    'scripting': ['none', 'initial-only', 'enabled'],
    'update': ['none', 'slow', 'fast'],
    'overflow-block': ['none', 'scroll', 'paged'],
    'overflow-inline': ['none', 'scroll'],
    'scan': ['interlace', 'progressive'],
    'grid': ['0', '1']
};

export const MEDIA_TYPES = ['all', 'screen', 'print'];
export const MEDIA_WORDS = ['and', 'not', 'only', 'or', ...MEDIA_TYPES];

export function mediaFeatureNames(): string[] {
    const range = Object.keys(RANGE_FEATURES);
    return [...range, ...range.map(r => `min-${r}`), ...range.map(r => `max-${r}`), ...Object.keys(DISCRETE_FEATURES)];
}

/** Which features a query may use, and how to name them in messages. */
export interface FeatureSet {
    kind: string;
    range: Record<string, MediaValueType>;
    discrete: Record<string, string[]>;
}

export const MEDIA_FEATURES: FeatureSet = { kind: 'media feature', range: RANGE_FEATURES, discrete: DISCRETE_FEATURES };

/** Size container features (style() queries are not supported yet). */
export const CONTAINER_FEATURES: FeatureSet = {
    kind: 'container feature',
    range: { 'width': 'length', 'height': 'length', 'inline-size': 'length', 'block-size': 'length', 'aspect-ratio': 'ratio' },
    discrete: { 'orientation': ['portrait', 'landscape'] }
};

export function featureNames(set: FeatureSet): string[] {
    const range = Object.keys(set.range);
    return [...range, ...range.map(r => `min-${r}`), ...range.map(r => `max-${r}`), ...Object.keys(set.discrete)];
}

// ---------------------------------------------------------------- at-rule descriptors

/** Descriptors of @font-face, from the css-tree data. */
export const FONT_FACE_DESCRIPTORS: ReadonlySet<string> = new Set(Object.keys(
    (csstree.lexer as unknown as { atrules: Record<string, { descriptors?: Record<string, unknown> }> }).atrules['font-face']?.descriptors ?? {}
));

export function fontFaceAccepts(descriptor: string, value: string): boolean {
    return !csstree.lexer.matchAtruleDescriptor('font-face', descriptor, value).error;
}

/** Words of the animation shorthand that are not animation names. */
export const ANIMATION_KEYWORDS: ReadonlySet<string> = new Set([
    'none', 'auto', 'infinite', 'normal', 'reverse', 'alternate', 'alternate-reverse', 'forwards', 'backwards', 'both',
    'running', 'paused', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'linear', 'step-start', 'step-end',
    'replace', 'add', 'accumulate', 'inherit', 'initial', 'unset', 'revert', 'revert-layer'
]);
