# @ss-link/feature-memory-explorer

Funcionalidad "Explorador de memoria" (capa `feature`: solo depende de `core`).

- `src/logic` (`./logic`, corre en el motor, donde está la memoria): `Scanner` (búsqueda por filtros sobre una región) y `findPointersTo`; atiende `ExplorerCmd` y responde `ExplorerMsg`; refresca los candidatos cada 6 fotogramas.
- `src/ui` (`./ui`, corre en la ventana): `MemoryExplorer`, React; "Copiar JSON" usa `navigator.clipboard` y `fieldRefSnippet`.
- `src/messages.ts`: el contrato entre ambas partes.
- Para encontrar direcciones estables de verdad, `tools/` (README, "Cómo encontrar direcciones").
