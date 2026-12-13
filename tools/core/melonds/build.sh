#!/usr/bin/env bash
# Compila el núcleo propio (ADR 0032): melonDS DS con los parches de patches/, como la versión oficial (MSYS2 MINGW64).
# Uso, desde una consola MINGW64 de MSYS2:  tools/core/melonds/build.sh [carpeta-de-trabajo]
# Deja en <carpeta-de-trabajo>/out el zip melondsds_libretro-sslink-win64.zip y su .sha256.
#
# La carpeta de trabajo tiene que tener una ruta corta: con las dependencias dentro, las rutas pasan de 260 caracteres.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=/dev/null
source <(tr -d '\r' < "$here/source.env")
version="${MELONDSDS_VERSION}-sslink.${SSLINK_BUILD}"
work="${1:-$(cygpath -u "${LOCALAPPDATA:-/tmp}")/sslink-core}"
# La carpeta se vacía entera: solo si no existe o la creó este script (lleva su marca). Nunca una que tenga otras cosas.
if [ -e "$work" ] && [ ! -e "$work/.sslink-core" ]; then
  echo "'$work' ya existe y no es una carpeta de trabajo de build.sh: no la vacío. Pasa otra que no exista." >&2
  exit 1
fi
# CMake descarga las dependencias desde cmd.exe: el git de MSYS2 no sabe trabajar así, el de Windows sí.
git_for_cmake="${GIT_FOR_CMAKE:-C:/Program Files/Git/cmd/git.exe}"
[ -x "$(cygpath -u "$git_for_cmake")" ] || { echo "No encuentro el Git de Windows en '$git_for_cmake' (GIT_FOR_CMAKE)." >&2; exit 1; }

echo "== melonDS DS $version en $work"
rm -rf "$work"
mkdir -p "$work/out"
touch "$work/.sslink-core"

# Un commit concreto, sin historia y sin convertir los saltos de línea (los parches van en LF).
checkout() { # repo commit carpeta
  git -c init.defaultBranch=main init -q "$3"
  git -C "$3" config core.autocrlf false
  git -C "$3" fetch -q --depth 1 "$1" "$2"
  git -C "$3" checkout -q FETCH_HEAD
}
checkout "$MELONDSDS_REPO" "$MELONDSDS_COMMIT" "$work/melonds-ds"
checkout "$MELONDS_REPO" "$MELONDS_COMMIT" "$work/melonDS"
git -C "$work/melonds-ds" apply --whitespace=nowarn "$here/patches/melonds-ds-audio-video-enable.patch"
git -C "$work/melonDS" apply --whitespace=nowarn "$here/patches/melonDS-skip-draw-2d.patch"

cmake -S "$work/melonds-ds" -B "$work/b" -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DMELONDSDS_VERSION_SUFFIX="-sslink.${SSLINK_BUILD}" \
  -DFETCHCONTENT_SOURCE_DIR_MELONDS="$(cygpath -m "$work/melonDS")" \
  -DGIT_EXECUTABLE="$git_for_cmake"
cmake --build "$work/b" --parallel

dll="$work/b/src/libretro/melondsds_libretro.dll"
# Solo bibliotecas de Windows, y la de C la misma que el oficial: la hora fija (ADR 0026) cambia la zona de msvcrt.dll.
imports="$(objdump -p "$dll" | sed -n 's/^\s*DLL Name: //p' | tr 'A-Z' 'a-z' | sort -u | tr '\n' ' ')"
echo "== importa: $imports"
[ "$imports" = "iphlpapi.dll kernel32.dll msvcrt.dll ws2_32.dll " ] || {
  echo "El núcleo importa otras bibliotecas que las del oficial: no se empaqueta." >&2
  exit 1
}

pkg="$work/pkg"
mkdir -p "$pkg/patches"
cp "$dll" "$work/b/melondsds-LICENSE.txt" "$pkg/"
cp "$here/patches/"*.patch "$pkg/patches/"
cp "$here/build.sh" "$here/source.env" "$pkg/"
cat > "$pkg/FUENTES.txt" <<EOF
melonDS DS $version, compilado para ss-link (https://github.com/SamuelFriasNieto/ss-link, ADR 0032).

Es software libre, GPL-3.0 (melondsds-LICENSE.txt). Se compila así:
- melonDS DS: $MELONDSDS_REPO, commit $MELONDSDS_COMMIT, con patches/melonds-ds-audio-video-enable.patch
- melonDS:    $MELONDS_REPO, commit $MELONDS_COMMIT, con patches/melonDS-skip-draw-2d.patch
- MSYS2 MINGW64, con build.sh y source.env (también aquí, y en tools/core/melonds del repositorio de ss-link).

Los cambios: cuando el frontend dice con GET_AUDIO_VIDEO_ENABLE que no va a enseñar un fotograma, no se dibuja su 2D,
salvo mientras el juego usa la captura de pantalla de la DS (escribe en la VRAM: el juego no nota la diferencia).
EOF
(cd "$pkg" && cmake -E tar cf "$work/out/melondsds_libretro-sslink-win64.zip" --format=zip -- *)
(cd "$work/out" && sha256sum melondsds_libretro-sslink-win64.zip > melondsds_libretro-sslink-win64.zip.sha256)
echo "== listo: $work/out"
cat "$work/out/melondsds_libretro-sslink-win64.zip.sha256"
