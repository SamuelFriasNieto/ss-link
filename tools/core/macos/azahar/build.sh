#!/usr/bin/env bash
# Compila el núcleo de 3DS para macOS (ADR 0081): el mismo Azahar que el de Windows, con sus parches y los de aquí.
# Uso:  tools/core/macos/azahar/build.sh <carpeta-de-trabajo>
# La carpeta no puede existir. Dentro, en pkg/, deja el núcleo y MoltenVK, con sus licencias.
set -euo pipefail

here="$(CDPATH='' cd "$(dirname "$0")" && pwd)"
windows="$here/../../azahar"
# shellcheck source=tools/core/macos/common.sh
. "$here/../common.sh"
# shellcheck source=tools/core/azahar/source.env
. "$windows/source.env"
# shellcheck source=tools/core/macos/azahar/moltenvk.env
. "$here/moltenvk.env"
version="${AZAHAR_VERSION}-sslink.${SSLINK_BUILD}"
start "$@"
echo "== Azahar $version in $work"

source_name="azahar-unified-source-${AZAHAR_VERSION}.tar.xz"
download "$AZAHAR_REPO/releases/download/${AZAHAR_VERSION}/$source_name" "$AZAHAR_SOURCE_SHA256" "$work/$source_name"
download "$MOLTENVK_URL" "$MOLTENVK_SHA256" "$work/moltenvk.tar"
mkdir "$work/az" "$work/moltenvk"
tar -xf "$work/$source_name" -C "$work/az" --strip-components=1
tar -xf "$work/moltenvk.tar" -C "$work/moltenvk" --strip-components=1
[ "$(tr -d '\r\n' < "$work/az/GIT-COMMIT")" = "$AZAHAR_COMMIT" ] || die "The source code isn't the one of commit $AZAHAR_COMMIT."
apply_patches "$work/az" "$windows/patches/"*.patch "$here/patches/"*.patch

# GIT_TAG es la versión que dice el núcleo.
configure "$work/az" "$work/b" -DGIT_TAG="$version" -DENABLE_LIBRETRO=ON -DENABLE_VULKAN=ON -DENABLE_LTO=OFF \
  -DENABLE_TESTS=OFF -DCITRA_WARNINGS_AS_ERRORS=OFF
cmake --build "$work/b" --target citra_libretro
core="$(find "$work/b/bin" -name azahar_libretro.dylib)"
[ -n "$core" ] || die "azahar_libretro.dylib wasn't built."
finish_library "$core"
cp "$work/az/LICENSE.txt" "$work/pkg/azahar-LICENSE.txt"

# MoltenVK, al lado del núcleo, que es donde la busca, y solo la parte de este procesador.
lipo "$work/moltenvk/MoltenVK/dynamic/dylib/macOS/libMoltenVK.dylib" -thin "$arch" -output "$work/libMoltenVK.dylib"
finish_library "$work/libMoltenVK.dylib"
cp "$work/moltenvk/LICENSE" "$work/pkg/MoltenVK-LICENSE.txt"
