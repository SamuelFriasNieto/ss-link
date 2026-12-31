// Andamiaje de una funcionalidad nueva (skill /nueva-funcionalidad).
// Uso: node tools/scaffold/feature.mjs <id-en-kebab> [--desktop]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatFiles } from '../harness/format.mjs';

const ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const pascal = (id) =>
  id
    .split('-')
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join('');
const camel = (id) => pascal(id)[0].toLowerCase() + pascal(id).slice(1);

function files(id, { desktop }) {
  const Name = pascal(id);
  const logic = `${camel(id)}Logic`;
  const exportsMap = { './logic': './src/logic/index.ts', './ui': `./src/ui/${Name}.tsx` };
  if (desktop) exportsMap['./desktop'] = './src/desktop/index.ts';
  return {
    'package.json': `${JSON.stringify(
      {
        name: `@ss-link/feature-${id}`,
        version: '0.2.0',
        private: true,
        license: 'GPL-3.0-or-later',
        description: `Funcionalidad "${Name}". (Describe aquí qué hace.)`,
        exports: exportsMap,
        scripts: { typecheck: 'tsc --noEmit', test: 'vitest run' },
        dependencies: { '@ss-link/core': 'workspace:*' },
        peerDependencies: { react: '^19.0.0' },
        devDependencies: {
          '@testing-library/dom': '^10.4.1',
          '@testing-library/react': '^16.3.0',
          '@types/react': '^19.2.7',
          ...(desktop ? { '@types/node': '^26.6.11' } : {}),
          jsdom: '^29.1.1',
          react: '^19.2.1',
          'react-dom': '^19.2.1',
          typescript: '^5.9.3',
          vitest: '^5.1.2',
        },
      },
      null,
      2,
    )}\n`,
    'tsconfig.json': `{\n  "extends": "../../../tsconfig.base.json",\n  "include": ["src"]\n}\n`,
    'CLAUDE.md': `# @ss-link/feature-${id}\n\nFuncionalidad "${Name}" (capa \`feature\`: puede depender de \`core\` y de familias; nunca de motores ni de otras funcionalidades).\n\n- \`src/logic\` (\`./logic\`, corre en el motor): \`${logic}\`. Pide capacidades en \`requires\` y puertos en \`requiresPorts\`. Nunca DOM ni React.\n- \`src/ui\` (\`./ui\`, corre en la ventana): \`${Name}\`, React.\n- \`src/messages.ts\`: el contrato entre ambas partes.\n- \`src/texts\`: lo que lee el jugador, en cada idioma (ADR 0075). La lógica lo elige con \`ctx.locale\` y la interfaz con \`locale\`.\n${desktop ? '- `src/desktop` (`./desktop`): adaptador de escritorio del puerto propio de esta funcionalidad; la única parte que puede usar Node o Electron (ADR 0007).\n' : ''}`,
    'src/messages.ts': `/** Lo que la lógica (motor) envía a la interfaz (ventana). */\nexport interface ${Name}Msg {\n  frame: number;\n}\n`,
    'src/texts/es.ts': `export const es = {\n  title: '${Name}',\n  waiting: 'Esperando…',\n  frame: (n: number) => \`Fotograma \${n}\`,\n};\n\nexport type Texts = typeof es;\n`,
    'src/texts/en.ts': `import type { Texts } from './es';\n\nexport const en: Texts = {\n  title: '${Name}',\n  waiting: 'Waiting…',\n  frame: (n) => \`Frame \${n}\`,\n};\n`,
    'src/texts/pt-BR.ts': `import type { Texts } from './es';\n\nexport const ptBR: Texts = {\n  title: '${Name}',\n  waiting: 'Esperando…',\n  frame: (n) => \`Quadro \${n}\`,\n};\n`,
    'src/texts/fr.ts': `import type { Texts } from './es';\n\nexport const fr: Texts = {\n  title: '${Name}',\n  waiting: 'En attente…',\n  frame: (n) => \`Image \${n}\`,\n};\n`,
    'src/texts/index.ts': `import type { Locale } from '@ss-link/core';\nimport { en } from './en';\nimport { es, type Texts } from './es';\nimport { fr } from './fr';\nimport { ptBR } from './pt-BR';\n\nexport const texts: Record<Locale, Texts> = { es, en, 'pt-BR': ptBR, fr };\n`,
    'src/logic/index.ts': `import { type FeaturePlugin, UI_BRIDGE } from '@ss-link/core';\nimport type { ${Name}Msg } from '../messages';\n\nexport const ${id.replace(/-/g, '_').toUpperCase()}_ID = '${id}';\n\nexport const ${logic}: FeaturePlugin = {\n  kind: 'feature',\n  id: '${id}',\n  name: '${Name}',\n  requires: [],\n  requiresPorts: [UI_BRIDGE],\n  activate(ctx) {\n    const channel = ctx.ports.get(UI_BRIDGE)!.channel<${Name}Msg>('${id}');\n    return ctx.events.on('frame', (frame) => {\n      if (frame % 60 === 0) channel.post({ frame });\n    });\n  },\n};\n`,
    'src/logic/index.test.ts': `import { CapabilityRegistry, EventBus, PortRegistry, UI_BRIDGE, type CoreEvents, type SessionContext, type UiBridge } from '@ss-link/core';\nimport { expect, test } from 'vitest';\nimport type { ${Name}Msg } from '../messages';\nimport { ${logic} } from './index';\n\ntest('envía un mensaje cada 60 fotogramas', () => {\n  const posted: ${Name}Msg[] = [];\n  const bridge: UiBridge = { channel: <M>() => ({ post: (m: M) => void posted.push(m as ${Name}Msg), on: () => ({ dispose() {} }) }) };\n  const ports = new PortRegistry();\n  ports.set(UI_BRIDGE, bridge);\n  const events = new EventBus<CoreEvents>();\n  const ctx: SessionContext = { locale: 'es', rom: { sha1: 'x', header: { title: 'T', gameCode: 'XXXX' }, systemId: 'nds' }, match: null, capabilities: new CapabilityRegistry(), ports, events, memory: () => null };\n  ${logic}.activate(ctx);\n  for (let i = 1; i <= 120; i++) events.emit('frame', i);\n  expect(posted).toEqual([{ frame: 60 }, { frame: 120 }]);\n});\n`,
    [`src/ui/${Name}.tsx`]: `import type { Locale, UiChannel } from '@ss-link/core';\nimport { useEffect, useState } from 'react';\nimport type { ${Name}Msg } from '../messages';\nimport { texts } from '../texts';\n\nexport function ${Name}({ channel, locale }: { channel: UiChannel<${Name}Msg>; locale: Locale }) {\n  const t = texts[locale];\n  const [msg, setMsg] = useState<${Name}Msg | null>(null);\n  useEffect(() => {\n    const sub = channel.on(setMsg);\n    return () => sub.dispose();\n  }, [channel]);\n  return (\n    <>\n      <h2>{t.title}</h2>\n      <p className="muted">{msg ? t.frame(msg.frame) : t.waiting}</p>\n    </>\n  );\n}\n`,
    ...(desktop
      ? {
          'src/desktop/index.ts': `// Adaptador de escritorio del puerto propio de esta funcionalidad (ADR 0007). Única parte que puede usar Node o Electron.\n// El puerto (solo tipos) se define en src/logic con defineKey y se declara en requiresPorts; este adaptador lo implementa\n// y se registra con ports.set(...) en apps/desktop/src/engine/host.ts (proceso del motor), junto a los demás puertos.\nimport { platform } from 'node:os';\n\nexport const desktopInfo = () => ({ platform: platform() });\n`,
        }
      : {}),
  };
}

/** La lista de la columna en `features.ts`, hasta la sala, que va la última. */
const COLUMN_LIST = /(export const COLUMN: readonly string\[\] = \[[^\]]*?)('room',?\s*\])/;

function register(root, id) {
  const Name = pascal(id);
  const logic = `${camel(id)}Logic`;
  const pluginsPath = join(root, 'apps/desktop/src/plugins.ts');
  let plugins = readFileSync(pluginsPath, 'utf8');
  plugins = plugins.replace(/((?:^import .*\n)+)/m, `$1import { ${logic} } from '@ss-link/feature-${id}/logic';\n`);
  plugins = plugins.replace(/features: \[([^\]]*)\]/, (_m, list) => {
    const others = list.trim().replace(/,$/, '');
    return `features: [${others ? `${others}, ` : ''}${logic}]`;
  });
  writeFileSync(pluginsPath, plugins);

  const featuresPath = join(root, 'apps/desktop/src/renderer/features.ts');
  let features = readFileSync(featuresPath, 'utf8');
  features = features.replace(/((?:^import .*\n)+)/m, `$1import { ${Name} } from '@ss-link/feature-${id}/ui';\n`);
  features = features.replace(/(export const features: Record<string, FeatureUi> = \{[^}]*?)\n?(\};)/, `$1\n  '${id}': ${Name} as FeatureUi,\n$2`);
  // Sin sitio en la columna, la app no la pinta: va justo antes de la sala, y se mueve cambiando COLUMN, IN_HERE o IN_ROOM.
  features = features.replace(COLUMN_LIST, `$1'${id}', $2`);
  writeFileSync(featuresPath, features);

  const pkgPath = join(root, 'apps/desktop/package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  pkg.dependencies = { ...pkg.dependencies, [`@ss-link/feature-${id}`]: 'workspace:*' };
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
}

/** Crea packages/features/<id> y lo registra en la app de escritorio. Devuelve las rutas creadas (relativas, con `/`). */
export function scaffoldFeature(root, id, { desktop }) {
  if (!ID.test(id)) throw new Error(`id inválido "${id}": usa kebab-case en minúsculas (p. ej. "estado-discord")`);
  const dir = join(root, 'packages/features', id);
  if (existsSync(dir)) throw new Error(`Ya existe packages/features/${id}`);
  // Antes de crear nada: sin sitio en la columna, la interfaz nueva no saldría nunca en la app.
  if (!COLUMN_LIST.test(readFileSync(join(root, 'apps/desktop/src/renderer/features.ts'), 'utf8')))
    throw new Error("No encuentro la lista COLUMN (terminada en 'room') en apps/desktop/src/renderer/features.ts: pon al día tools/scaffold/feature.mjs");
  const created = [];
  for (const [rel, content] of Object.entries(files(id, { desktop }))) {
    const full = join(dir, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
    created.push(`packages/features/${id}/${rel}`);
  }
  register(root, id);
  const formatted = formatFiles(root, [...created, 'apps/desktop/src/plugins.ts', 'apps/desktop/src/renderer/features.ts']);
  if (!formatted.ok) throw new Error(`Está creada, pero no se ha podido formatear:\n${formatted.output}`);
  return created;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const id = process.argv[2];
  const root = fileURLToPath(new URL('../..', import.meta.url));
  for (const f of scaffoldFeature(root, id, { desktop: process.argv.includes('--desktop') })) console.log(f);
  console.log(
    'Registrada en apps/desktop/src/plugins.ts y renderer/features.ts (en la columna, justo antes de la sala). Ponle nombre en cada idioma en apps/desktop/src/texts (`features` y `panels`). Ejecuta "pnpm install", "pnpm architecture" (pone al día el mapa: mete tools/architecture/snapshot.txt en el commit) y luego "pnpm format:check && pnpm lint && pnpm typecheck && pnpm test".',
  );
}
