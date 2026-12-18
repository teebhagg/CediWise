import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const appRoot = path.resolve(__dirname, "../..", "app");
const componentsRoot = path.resolve(__dirname, "../..", "components");
const nativePressControlNames = new Set([
  "Pressable",
  "TouchableOpacity",
  "TouchableHighlight",
  "TouchableWithoutFeedback",
  "Button",
]);

function collectTypeScriptFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return collectTypeScriptFiles(filePath);
    return /\.tsx?$/.test(entry.name) ? [filePath] : [];
  });
}

function getNativePressControlViolations(filePath: string): string[] {
  const source = fs.readFileSync(filePath, "utf8");
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const nativeNames = new Set<string>();
  const usedNativeNames = new Map<string, number>();

  function visit(node: ts.Node) {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text === "react-native" &&
      node.importClause?.namedBindings &&
      ts.isNamedImports(node.importClause.namedBindings)
    ) {
      for (const specifier of node.importClause.namedBindings.elements) {
        if (nativePressControlNames.has(specifier.propertyName?.text ?? specifier.name.text)) {
          nativeNames.add(specifier.name.text);
        }
      }
    }

    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const name = node.tagName.getText(sourceFile);
      if (nativeNames.has(name)) usedNativeNames.set(name, node.getStart(sourceFile));
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return [...usedNativeNames].map(([name, position]) => {
    const { line } = sourceFile.getLineAndCharacterOfPosition(position);
    return `${filePath}:${line + 1} uses raw React Native ${name}`;
  });
}

describe("HeroNative control architecture", () => {
  it("routes app-owned buttons and press actions through the shared HeroNative adapters", () => {
    const files = [
      ...collectTypeScriptFiles(appRoot),
      ...collectTypeScriptFiles(componentsRoot),
    ];
    const violations = files.flatMap(getNativePressControlViolations);

    expect(violations).toEqual([]);
  });
});
