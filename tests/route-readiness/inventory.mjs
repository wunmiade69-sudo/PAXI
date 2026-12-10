import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Read the LIVE route table, not legacy client/src/App.tsx or filenames.
// No application imports execute, and no SDK/backend transport is constructed.
export function readRouteInventory(root) {
  const filename = 'client/src/app/router/AppRouter.tsx';
  const source = readFileSync(path.join(root, filename), 'utf8');
  const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lazy = new Map();
  const routes = [];
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const text = node.initializer.getText(ast);
      const imported = text.match(/import\(['"]([^'"]+)['"]\)/);
      if (imported) {
        const selected = ts.isCallExpression(node.initializer) ? node.initializer.arguments[1] : null;
        lazy.set(node.name.text, { import: imported[1], export: selected && ts.isStringLiteral(selected) ? selected.text : 'default' });
      }
    }
    if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && node.tagName.getText(ast) === 'Route') {
      const attributes = Object.fromEntries(node.attributes.properties.filter(ts.isJsxAttribute).map(attr => [attr.name.getText(ast), attr.initializer]));
      const pathname = attributes.path;
      if (pathname && ts.isStringLiteral(pathname)) {
        const element = attributes.element?.getText(ast) ?? '';
        const component = element.match(/<([A-Za-z][\w.]*)/)?.[1] ?? null;
        let inPlayerShell = false;
        let developmentOnly = false;
        for (let parent = node.parent; parent; parent = parent.parent) {
          if (ts.isJsxElement(parent) && parent.openingElement.tagName.getText(ast) === 'Route') {
            inPlayerShell ||= parent.openingElement.attributes.getText(ast).includes('AppShell');
          }
          if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
            developmentOnly ||= /import\.meta\.env\.DEV/.test(parent.left.getText(ast));
          }
        }
        routes.push({ path: pathname.text, component, ...lazy.get(component), inPlayerShell, developmentOnly,
          redirect: component === 'Navigate' ? element.match(/\bto=['"]([^'"]+)['"]/)?.[1] ?? null : null });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return { source: filename, routes };
}

export function resolveRouteImport(root, specifier) {
  const aliases = { '@features/': 'features/', '@app/': 'app/', '@/': '' };
  const prefix = Object.keys(aliases).find(key => specifier.startsWith(key));
  if (!prefix) throw new Error(`Unclassified route import: ${specifier}`);
  return path.join(root, 'client/src', aliases[prefix], `${specifier.slice(prefix.length)}.tsx`);
}

export function exportedNames(filename) {
  const ast = ts.createSourceFile(filename, readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names = new Set();
  for (const statement of ast.statements) {
    const exported = statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword);
    if (exported) {
      if (statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.DefaultKeyword)) names.add('default');
      if (statement.name) names.add(statement.name.getText(ast));
      if (ts.isVariableStatement(statement)) for (const item of statement.declarationList.declarations) names.add(item.name.getText(ast));
    }
    if (ts.isExportAssignment(statement)) names.add('default');
    if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const item of statement.exportClause.elements) names.add(item.name.text);
    }
  }
  return names;
}
