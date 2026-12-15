/**
 * Services wiring.
 */
import { type Module, inject } from 'langium';
import {
    createDefaultModule, createDefaultSharedModule, type DefaultSharedModuleContext,
    type LangiumServices, type LangiumSharedServices, type PartialLangiumServices, type PartialLangiumSharedServices
} from 'langium/lsp';
import { TssGeneratedModule, TssGeneratedSharedModule, TssLanguageMetaData } from './generated/module.js';
import { TssScopeComputation } from './tss-scope.js';
import { TssLinker } from './tss-linker.js';
import { registerValidationChecks, TssDocumentValidator } from './tss-validator.js';
import { TssHoverProvider } from './tss-hover.js';
import { TssWorkspaceManager } from './builtins.js';

export type TssServices = LangiumServices;

export const TssModule: Module<TssServices, PartialLangiumServices> = {
    // `rem(24)` is ambiguous (a call, or `rem` followed by `(24)`); the parser rightly
    // picks the call. Production mode keeps Chevrotain's ambiguity log quiet.
    LanguageMetaData: () => ({
        ...TssLanguageMetaData,
        mode: process.env.TSS_GRAMMAR_DEBUG ? 'development' : 'production'
    }),
    references: {
        ScopeComputation: services => new TssScopeComputation(services),
        Linker: services => new TssLinker(services)
    },
    validation: {
        DocumentValidator: services => new TssDocumentValidator(services)
    },
    lsp: {
        HoverProvider: services => new TssHoverProvider(services)
    }
};

export const TssSharedModule: Module<LangiumSharedServices, PartialLangiumSharedServices> = {
    workspace: {
        WorkspaceManager: shared => new TssWorkspaceManager(shared)
    }
};

export function createTssServices(context: DefaultSharedModuleContext): { shared: LangiumSharedServices; Tss: TssServices } {
    const shared = inject(createDefaultSharedModule(context), TssGeneratedSharedModule, TssSharedModule);
    const Tss = inject(createDefaultModule({ shared }), TssGeneratedModule, TssModule);
    shared.ServiceRegistry.register(Tss);
    registerValidationChecks(Tss);
    if (!context.connection) {
        // No language client: the configuration provider has nothing to wait for.
        shared.workspace.ConfigurationProvider.initialized({});
    }
    return { shared, Tss };
}
