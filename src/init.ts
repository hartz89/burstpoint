import ts from 'typescript';
import path from 'node:path';

/** Read a component's prop types and draft a spec for it. What cannot be generated is left as a TODO. */
export function draft(file: string, wanted?: string): { name: string; source: string; todo: string[] } {
  const config = ts.findConfigFile(path.dirname(file), ts.sys.fileExists);
  const options = config ? ts.parseJsonConfigFileContent(ts.readConfigFile(config, ts.sys.readFile).config, ts.sys, path.dirname(config)).options : {};
  const program = ts.createProgram([file], { ...options, jsx: ts.JsxEmit.ReactJSX, strict: true, noEmit: true, skipLibCheck: true });
  const checker = program.getTypeChecker(), sf = program.getSourceFile(file);
  if (!sf) throw new Error(`Cannot read ${file}`);
  const mod = checker.getSymbolAtLocation(sf);
  const exported = (mod ? checker.getExportsOfModule(mod) : []).filter((s) => {
    const local = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
    return /^[A-Z]/.test(s.name === 'default' ? 'D' : s.name) && checker.getTypeOfSymbolAtLocation(local, sf).getCallSignatures().length;
  });
  const sym = wanted ? exported.find((s) => s.name === wanted) : exported[0];
  if (!sym) throw new Error(`No exported component${wanted ? ` named ${wanted}` : ''} in ${file}`);
  const base = path.basename(file).replace(/\.\w+$/, '');
  const name = sym.name === 'default' ? base.replace(/\W/g, '') : sym.name;
  const local = sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
  const param = checker.getTypeOfSymbolAtLocation(local, sf).getCallSignatures()[0].getParameters()[0];
  const used = new Set<string>(), lines: string[] = [], todo: string[] = [];
  const add = (fn: string, code: string, k: string) => { used.add(fn); lines.push(`    ${/^\w+$/.test(k) ? k : JSON.stringify(k)}: ${code},`); };
  for (const p of param ? checker.getPropertiesOfType(checker.getTypeOfSymbolAtLocation(param, sf)) : []) {
    // Skip the hundreds of DOM attributes that a component inherits from React's own types.
    if (p.declarations?.every((d) => /node_modules\/(@types\/react|csstype)/.test(d.getSourceFile().fileName))) continue;
    const optional = !!(p.flags & ts.SymbolFlags.Optional);
    const type = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(p, sf));
    const slot = /React(Node|Element)|JSX\.Element/.test(checker.typeToString(type));
    const parts = type.isUnion() ? type.types : [type];
    if (parts.every((t) => t.flags & ts.TypeFlags.BooleanLiteral)) add('bool', 'bool()', p.name);
    else if (parts.every((t) => t.isStringLiteral() || t.isNumberLiteral())) add('oneOf', `oneOf(${parts.map((t) => JSON.stringify((t as ts.LiteralType).value)).join(', ')})`, p.name);
    else if (slot ? /^(children|title|label|description)$/.test(p.name) : parts.some((t) => t.flags & ts.TypeFlags.String)) {
      const n = p.name.toLowerCase();
      if (/href|url|src|class|^id$|key|testid/.test(n)) { if (!optional) todo.push(p.name); continue; }
      add('text', `text.${/email/.test(n) ? 'email' : /price|amount|total|cost/.test(n) ? 'money' : /name|author|user/.test(n) ? 'name' : /title|heading|description|body|message/.test(n) ? 'title' : 'label'}()`, p.name);
    } else if (type.flags & ts.TypeFlags.Number) add('int', 'int(0, 9999)', p.name);
    else if (!optional) todo.push(p.name);
  }
  const imp = sym.name === 'default' ? `import ${name} from './${base}';` : `import { ${name} } from './${base}';`;
  const extra = todo.map((t) => ` /* TODO: ${t} */`).join('');
  return { name, todo, source: `import { ${['proof', ...[...used].sort()].join(', ')} } from 'burstpoint';
${imp}

// Set each \`max\` to the longest value you intend to support.
export default proof(${JSON.stringify(name)}, {
  props: {
${lines.join('\n')}
  },
  render: (props) => <${name} {...props}${extra} />,
});
` };
}
