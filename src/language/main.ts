#!/usr/bin/env node
/**
 * Language server entry: tss-language-server --stdio
 */
import { startLanguageServer } from 'langium/lsp';
import { NodeFileSystem } from 'langium/node';
import { createConnection, ProposedFeatures } from 'vscode-languageserver/node';
import { createTssServices } from './tss-module.js';

const connection = createConnection(ProposedFeatures.all);
const { shared } = createTssServices({ connection, ...NodeFileSystem });
startLanguageServer(shared);
