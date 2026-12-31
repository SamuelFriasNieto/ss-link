#!/usr/bin/env bash
# Compila el núcleo de DS para macOS (ADR 0081): el mismo melonDS DS que el de Windows, con sus parches y los de aquí.
# Uso:  tools/core/macos/melonds/build.sh <carpeta-de-trabajo>
# La carpeta no puede existir. Dentro, en pkg/, deja el núcleo con su licencia.
set -euo pipefail

here="$(CDPATH='' cd "$(dirname "$0")" && pwd)"
windows="$here/../../melonds"
# shellcheck source=tools/core/macos/common.sh
. "$here/../common.sh"
# shellcheck source=tools/core/melonds/source.env
. "$windows/source.env"
start "$@"
echo "== melonDS DS ${MELONDSDS_VERSION}-sslink.${SSLINK_BUILD} in $work"

# Son dos códigos, y cada parche dice en su nombre a cuál va.
checkout "$MELONDSDS_REPO" "$MELONDSDS_COMMIT" "$work/melonds-ds"
checkout "$MELONDS_REPO" "$MELONDS_COMMIT" "$work/melonDS"
apply_patches "$work/melonds-ds" "$windows/patches/melonds-ds-"*.patch "$here/patches/melonds-ds-"*.patch
apply_patches "$work/melonDS" "$windows/patches/melonDS-"*.patch "$here/patches/melonDS-"*.patch

configure "$work/melonds-ds" "$work/b" -DMELONDSDS_VERSION_SUFFIX="-sslink.${SSLINK_BUILD}" \
  -DFETCHCONTENT_SOURCE_DIR_MELONDS="$work/melonDS"
cmake --build "$work/b"
finish_library "$work/b/src/libretro/melondsds_libretro.dylib"
cp "$work/b/melondsds-LICENSE.txt" "$work/pkg/"
