#!/usr/bin/env bash
# Compila el núcleo de GBA (ADR 0080): mGBA para libretro con los parches de patches/ (MSYS2 MINGW64).
# Uso, desde una consola MINGW64 de MSYS2:  tools/core/mgba/build.sh [carpeta-de-trabajo]
# Deja en <carpeta-de-trabajo>/out el zip mgba_libretro-sslink-win64.zip y su .sha256.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=/dev/null
source <(tr -d '\r' < "$here/source.env")
version="${MGBA_VERSION}-sslink.${SSLINK_BUILD}"
work="${1:-$(cygpath -u "${LOCALAPPDATA:-/tmp}")/sslink-core-gba}"
# La carpeta se vacía entera: solo si no existe o la creó este script (lleva su marca). Nunca una que tenga otras cosas.
if [ -e "$work" ] && [ ! -e "$work/.sslink-core" ]; then
  echo "'$work' ya existe y no es una carpeta de trabajo de build.sh: no la vacío. Pasa otra que no exista." >&2
  exit 1
fi

echo "== mGBA $version en $work"
rm -rf "$work"
mkdir -p "$work/out" "$work/pkg/patches"
touch "$work/.sslink-core"

# Un commit concreto, sin historia y sin convertir los saltos de línea (los parches van en LF).
git -c init.defaultBranch=main init -q "$work/mgba"
git -C "$work/mgba" config core.autocrlf false
git -C "$work/mgba" fetch -q --depth 1 "$MGBA_REPO" "$MGBA_COMMIT"
git -C "$work/mgba" checkout -q FETCH_HEAD
for patch in "$here/patches/"*.patch; do
  git -C "$work/mgba" apply --whitespace=nowarn "$patch"
done
# mGBA saca de git la versión que dice el núcleo: con una etiqueta, es la etiqueta.
git -C "$work/mgba" tag "$version"

# LIBMGBA_ONLY y BUILD_LIBRETRO son las opciones de la compilación oficial.
cmake -S "$work/mgba" -B "$work/b" -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DLIBMGBA_ONLY=ON -DBUILD_LIBRETRO=ON \
  -DCMAKE_SHARED_LINKER_FLAGS=-static -DCMAKE_POLICY_VERSION_MINIMUM=3.5
cmake --build "$work/b" --target mgba_libretro --parallel "$(nproc)"

pkg="$work/pkg"
dll="$pkg/mgba_libretro.dll"
strip -s -o "$dll" "$work/b/mgba_libretro.dll"
# Solo bibliotecas de Windows, o no cargaría en el PC de nadie. Y la de C, msvcrt.dll, como el oficial: mGBA le pregunta
# la hora, y la hora fija (ADR 0026) cambia la zona de esa biblioteca.
imports="$(objdump -p "$dll" | sed -n 's/^\s*DLL Name: //p' | tr 'A-Z' 'a-z' | sort -u)"
echo "== importa: $(echo $imports)"
for name in $imports; do
  [ -e "$(cygpath -u "${SYSTEMROOT:-C:\\Windows}")/System32/$name" ] || {
    echo "El núcleo importa $name, que no es de Windows: no se empaqueta." >&2
    exit 1
  }
done
grep -qx 'msvcrt.dll' <<< "$imports" || { echo "El núcleo no usa msvcrt.dll: no se empaqueta." >&2; exit 1; }

# En un solo archivo, la de mGBA y la de inih, que va compilada dentro y pide que su aviso acompañe al binario.
{
  cat "$work/mgba/LICENSE"
  printf '\n\n==================================\nmGBA incluye inih:\n'
  cat "$work/mgba/src/third-party/inih/LICENSE.txt"
} > "$pkg/mgba-LICENSE.txt"
cp "$here/patches/"*.patch "$pkg/patches/"
cp "$here/build.sh" "$here/source.env" "$pkg/"
cat > "$pkg/FUENTES.txt" <<EOF
mGBA $version, compilado para ss-link (https://github.com/SamuelFriasNieto/ss-link, ADR 0080).

Es software libre, MPL-2.0, e incluye inih, BSD de 3 cláusulas (las dos, en mgba-LICENSE.txt). Se compila así:
- mGBA: $MGBA_REPO, commit $MGBA_COMMIT
  Su código: $MGBA_REPO/tree/$MGBA_COMMIT
  con los parches de patches/, también MPL-2.0.
- MSYS2 MINGW64, con build.sh y source.env (también aquí, y en tools/core/mgba del repositorio de ss-link).

El cambio: el juego puede pedir, en una dirección que la consola no usa, que los cuatro canales de sonido del chip vayan
más despacio.
EOF
(cd "$pkg" && cmake -E tar cf "$work/out/mgba_libretro-sslink-win64.zip" --format=zip -- *)
(cd "$work/out" && sha256sum mgba_libretro-sslink-win64.zip > mgba_libretro-sslink-win64.zip.sha256)
echo "== listo: $work/out"
cat "$work/out/mgba_libretro-sslink-win64.zip.sha256"
