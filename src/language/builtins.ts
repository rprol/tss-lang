/**
 * The built-in library: layout mixins available in every file, written in
 * TSS. A mixin of the same name in a file takes precedence over these.
 */
import { DefaultWorkspaceManager, type LangiumDocument, type LangiumSharedCoreServices, URI, type WorkspaceFolder } from 'langium';

export const BUILTIN_URI = 'builtin:///layout.tss';

export const BUILTIN_SOURCE = `// TSS layout library: available in every file.

// Children in a column, with space between them.
mixin stack(space: length = 1rem) {
  display: flex;
  flex-direction: column;
  gap: space;
}

// Children in a row that wraps, centered on the cross axis.
mixin cluster(space: length = 1rem, justify: "start" | "center" | "end" | "space-between" = "start") {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: justify;
  gap: space;
}

// A fixed-width first child next to a flexible last child; they stack when
// the last child would get narrower than contentMin.
mixin sidebar(width: length = 16rem, space: length = 1rem, contentMin: percentage = 50%) {
  display: flex;
  flex-wrap: wrap;
  gap: space;
  & > :first-child {
    flex-basis: width;
    flex-grow: 1;
  }
  & > :last-child {
    flex-basis: 0;
    flex-grow: 999;
    min-inline-size: contentMin;
  }
}

// As many columns of at least size as fit.
mixin autoGrid(size: length = 16rem, space: length = 1rem) {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(size, 100%), 1fr));
  gap: space;
}

// Items packed into columns by height: CSS grid lanes where supported,
// multi-column layout elsewhere.
mixin masonry(count: number = 3, space: length = 1rem) {
  columns: count;
  column-gap: space;
  & > * {
    break-inside: avoid;
    margin-block-end: space;
  }
  @supports (display: grid-lanes) {
    display: grid-lanes;
    grid-template-columns: repeat(count, 1fr);
    gap: space;
    columns: auto;
    & > * {
      margin-block-end: 0;
    }
  }
}
`;

export const isBuiltin = (document: LangiumDocument) => document.uri.toString() === BUILTIN_URI;

export function createBuiltinDocument(shared: LangiumSharedCoreServices): LangiumDocument {
    return shared.workspace.LangiumDocumentFactory.fromString(BUILTIN_SOURCE, URI.parse(BUILTIN_URI));
}

/** Loads the built-in library next to the workspace documents in the language server. */
export class TssWorkspaceManager extends DefaultWorkspaceManager {
    constructor(protected readonly shared: LangiumSharedCoreServices) {
        super(shared);
    }

    protected override async loadAdditionalDocuments(_folders: WorkspaceFolder[], collector: (document: LangiumDocument) => void): Promise<void> {
        collector(createBuiltinDocument(this.shared));
    }
}
