#!/usr/bin/env bash
# PROTOTIPO (#548). Compila nuestro núcleo de 3DS para Android: el código de source.env con los parches de patches/. Sin OpenGL: no se usa.
# Uso: android/azahar/build.sh <carpeta-de-trabajo-que-no-exista> <salida.so>
# En el entorno: ABI (arm64-v8a si no se dice; x86_64 es la del emulador), LTO (ON si no se dice), ANDROID_NDK_HOME, y git, cmake y
# ninja en el PATH (Visual Studio trae los dos últimos). La carpeta, de ruta corta: con las dependencias dentro, en Windows las rutas
# pasan de 260 caracteres.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
work="${1:?Falta la carpeta de trabajo}"
out="${2:?Falta dónde dejar el .so}"
# shellcheck source=/dev/null
source <(tr -d '\r' < "$here/source.env")
[ ! -e "$work" ] || { echo "'$work' ya existe: no la toco." >&2; exit 1; }
mkdir -p "$work/az"

# Con el commit basta: git comprueba lo que baja, también las dependencias, que son submódulos
git -C "$work/az" init -q
# También en los submódulos: ni rutas cortadas ni finales de línea cambiados
export GIT_CONFIG_COUNT=2 GIT_CONFIG_KEY_0=core.longpaths GIT_CONFIG_VALUE_0=true GIT_CONFIG_KEY_1=core.autocrlf GIT_CONFIG_VALUE_1=false
git -C "$work/az" fetch -q --depth 1 "$AZAHAR_REPO" "$AZAHAR_COMMIT"
git -C "$work/az" checkout -q FETCH_HEAD
git -C "$work/az" submodule --quiet update --init --recursive --depth 1 --jobs 8
# Como en el código que publica Azahar con cada versión. Un estado solo se carga en la misma en la que se guardó: sin esto, en ninguna
printf '%s' "$AZAHAR_COMMIT" > "$work/az/GIT-COMMIT"
printf '%s\n' "$AZAHAR_VERSION" > "$work/az/GIT-TAG"
for patch in "$here/patches/"*.patch; do
  tr -d '\r' < "$patch" | git -C "$work/az" apply -
done

cmake -S "$work/az" -B "$work/b" -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DGIT_TAG="${AZAHAR_VERSION}-sslink.${SSLINK_BUILD}-android" \
  -DCMAKE_TOOLCHAIN_FILE="${ANDROID_NDK_HOME//\\//}/build/cmake/android.toolchain.cmake" \
  -DANDROID_ABI="${ABI:-arm64-v8a}" -DANDROID_PLATFORM=android-26 -DANDROID_STL=c++_static \
  -DENABLE_LIBRETRO=ON -DENABLE_VULKAN=ON -DENABLE_OPENGL=OFF -DENABLE_LTO="${LTO:-ON}" -DENABLE_TESTS=OFF \
  -DCITRA_WARNINGS_AS_ERRORS=OFF -DCMAKE_POLICY_VERSION_MINIMUM=3.5 \
  -DCMAKE_SHARED_LINKER_FLAGS=-Wl,-z,max-page-size=16384
cmake --build "$work/b" --target citra_libretro --parallel "${JOBS:-$(nproc)}"
cp "$work/b/bin/Release/azahar_libretro.so" "$out"
echo "== listo: $out"
