#!/usr/bin/env bash
# Compila el núcleo de GBA para macOS (ADR 0081): el mismo mGBA que el de Windows, con sus parches y los de aquí.
# Uso:  tools/core/macos/mgba/build.sh <carpeta-de-trabajo>
# La carpeta no puede existir. Dentro, en pkg/, deja el núcleo con su licencia.
set -euo pipefail

here="$(CDPATH='' cd "$(dirname "$0")" && pwd)"
windows="$here/../../mgba"
# shellcheck source=tools/core/macos/common.sh
. "$here/../common.sh"
# shellcheck source=tools/core/mgba/source.env
. "$windows/source.env"
version="${MGBA_VERSION}-sslink.${SSLINK_BUILD}"
start "$@"
echo "== mGBA $version in $work"

checkout "$MGBA_REPO" "$MGBA_COMMIT" "$work/mgba"
apply_patches "$work/mgba" "$windows/patches/"*.patch "$here/patches/"*.patch
# mGBA saca de git la versión que dice el núcleo: con una etiqueta, es la etiqueta.
git -C "$work/mgba" -c tag.gpgSign=false tag "$version"

# LIBMGBA_ONLY y BUILD_LIBRETRO son las opciones de la compilación oficial.
configure "$work/mgba" "$work/b" -DLIBMGBA_ONLY=ON -DBUILD_LIBRETRO=ON
cmake --build "$work/b" --target mgba_libretro
finish_library "$work/b/mgba_libretro.dylib"

# En un solo archivo, la de mGBA y la de inih, que va compilada dentro y pide que su aviso acompañe al binario.
{
  cat "$work/mgba/LICENSE"
  printf '\n\n==================================\nmGBA incluye inih:\n'
  cat "$work/mgba/src/third-party/inih/LICENSE.txt"
} > "$work/pkg/mgba-LICENSE.txt"
