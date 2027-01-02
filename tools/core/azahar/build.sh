#!/usr/bin/env bash
# Compila el núcleo de 3DS (ADR 0073): Azahar para libretro con los parches de patches/ (MSYS2 MINGW64).
# Uso, desde una consola MINGW64 de MSYS2:  tools/core/azahar/build.sh [carpeta-de-trabajo]
# Deja en <carpeta-de-trabajo>/out el zip azahar_libretro-sslink-win64.zip y su .sha256.
#
# La carpeta de trabajo tiene que tener una ruta corta: con las dependencias dentro, las rutas pasan de 260 caracteres.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=/dev/null
source <(tr -d '\r' < "$here/source.env")
version="${AZAHAR_VERSION}-sslink.${SSLINK_BUILD}"
work="${1:-$(cygpath -u "${LOCALAPPDATA:-/tmp}")/sslink-core-3ds}"
# La carpeta se vacía entera: solo si no existe o la creó este script (lleva su marca). Nunca una que tenga otras cosas.
if [ -e "$work" ] && [ ! -e "$work/.sslink-core" ]; then
  echo "'$work' ya existe y no es una carpeta de trabajo de build.sh: no la vacío. Pasa otra que no exista." >&2
  exit 1
fi

echo "== Azahar $version en $work"
rm -rf "$work"
mkdir -p "$work/out" "$work/az"
touch "$work/.sslink-core"

source_name="azahar-unified-source-${AZAHAR_VERSION}.tar.xz"
source_url="$AZAHAR_REPO/releases/download/${AZAHAR_VERSION}/$source_name"
curl -fsSL --retry 3 -o "$work/$source_name" "$source_url"
echo "$AZAHAR_SOURCE_SHA256  $work/$source_name" | sha256sum -c -
# Dos enlaces simbólicos rotos de las pruebas de otras bibliotecas: MSYS2 no los sabe crear y aquí sobran.
tar -xf "$work/$source_name" -C "$work/az" --strip-components=1 \
  --exclude='*/zstd/tests/cli-tests' --exclude='*/SoundTouchDLL/LazarusTest'
[ "$(tr -d '\r\n' < "$work/az/GIT-COMMIT")" = "$AZAHAR_COMMIT" ] || { echo "El código no es el del commit $AZAHAR_COMMIT." >&2; exit 1; }
for patch in "$here/patches/"*.patch; do
  tr -d '\r' < "$patch" | patch -d "$work/az" -p1 --binary --fuzz=0
done

# GIT_TAG es la versión que dice el núcleo. El archivo GIT-TAG del código no vale: en GitHub Actions no lo mira.
cmake -S "$work/az" -B "$work/b" -G Ninja -DCMAKE_BUILD_TYPE=Release -DGIT_TAG="$version" \
  -DENABLE_LIBRETRO=ON -DENABLE_VULKAN=ON -DENABLE_LTO=OFF -DENABLE_TESTS=OFF \
  -DCITRA_WARNINGS_AS_ERRORS=OFF -DCMAKE_SHARED_LINKER_FLAGS=-static -DCMAKE_POLICY_VERSION_MINIMUM=3.5
cmake --build "$work/b" --target citra_libretro --parallel "$(nproc)"

pkg="$work/pkg"
mkdir -p "$pkg/patches"
dll="$pkg/azahar_libretro.dll"
strip -s -o "$dll" "$work/b/bin/Release/azahar_libretro.dll"
# Todo va enlazado dentro: con una biblioteca de MSYS2 fuera, el núcleo no cargaría en el PC de nadie.
imports="$(objdump -p "$dll" | sed -n 's/^\s*DLL Name: //p' | tr 'A-Z' 'a-z' | sort -u)"
echo "== importa: $(echo $imports)"
for name in $imports; do
  [ -e "$(cygpath -u "${SYSTEMROOT:-C:\\Windows}")/System32/$name" ] || {
    echo "El núcleo importa $name, que no es de Windows: no se empaqueta." >&2
    exit 1
  }
done

cp "$work/az/LICENSE.txt" "$pkg/azahar-LICENSE.txt"
cp "$here/patches/"*.patch "$pkg/patches/"
cp "$here/build.sh" "$here/source.env" "$pkg/"
cat > "$pkg/FUENTES.txt" <<EOF
Azahar $version, compilado para ss-link (https://github.com/SamuelFriasNieto/ss-link, ADR 0073).

Es software libre, GPL-3.0 (azahar-LICENSE.txt). Se compila así:
- Azahar $AZAHAR_VERSION: $AZAHAR_REPO, commit $AZAHAR_COMMIT
  Su código, con todas las dependencias: $source_url
  (SHA-256 $AZAHAR_SOURCE_SHA256), con los parches de patches/.
- MSYS2 MINGW64, con build.sh y source.env (también aquí, y en tools/core/azahar del repositorio de ss-link).

Los cambios: el núcleo abre Vulkan por su cuenta y entrega la imagen en memoria, prepara los gráficos en segundo plano,
deja leer y escribir la memoria del juego, ponerle la hora y llevar el sonido más despacio que el juego, no prepara las
imágenes que no se van a ver ni las repetidas, ofrece las demás con los colores en el orden de la ventana, da los archivos
al juego cuando los daría una consola, abre archivos de 2 GB o más y las copias descifradas que siguen diciendo que están
cifradas.
EOF
(cd "$pkg" && cmake -E tar cf "$work/out/azahar_libretro-sslink-win64.zip" --format=zip -- *)
(cd "$work/out" && sha256sum azahar_libretro-sslink-win64.zip > azahar_libretro-sslink-win64.zip.sha256)
echo "== listo: $work/out"
cat "$work/out/azahar_libretro-sslink-win64.zip.sha256"
