# Lo común a los build.sh de los tres núcleos en macOS (ADR 0081). No se ejecuta: se carga con `source`.
# Tiene que valer con el bash 3.2 que trae macOS: sin `source <(…)` ni arrays vacíos con `set -u`.

# El macOS más antiguo en el que funciona Node 24, que es con lo que se compila la app: se lo pide también a quien la abra
# (installer-macos.mjs). Electron se conforma con el 13.0, pero con ese el núcleo de 3DS no compila con Xcode 16.
export MACOSX_DEPLOYMENT_TARGET=13.5
export CMAKE_BUILD_PARALLEL_LEVEL="${CMAKE_BUILD_PARALLEL_LEVEL:-$(sysctl -n hw.ncpu)}"
arch="$(uname -m)"

die() {
  echo "$*" >&2
  exit 1
}

# Lo primero de cada build.sh: mira que este Mac tenga con qué compilar y crea la carpeta de trabajo, que deja en $work.
# Los mensajes van en inglés: también los lee quien solo quiere jugar, y el README le manda compilar la app.
start() { # carpeta
  local version
  [ $# -eq 1 ] || die "Usage: $0 <work folder, which must not exist>"
  # Lo que esta persona tenga puesto para compilar otras cosas, como un CPATH de Homebrew, metería en el núcleo código que
  # solo tiene este Mac.
  unset CFLAGS CXXFLAGS CPPFLAGS LDFLAGS SDKROOT CPATH C_INCLUDE_PATH CPLUS_INCLUDE_PATH OBJC_INCLUDE_PATH LIBRARY_PATH \
    CMAKE_PREFIX_PATH CMAKE_TOOLCHAIN_FILE
  # El compilador de verdad y no /usr/bin/cc, que mira en /usr/local/include antes que en lo que trae el núcleo.
  { CC="$(xcrun --find clang)" && CXX="$(xcrun --find clang++)" && SDKROOT="$(xcrun --show-sdk-path)"; } ||
    die "macOS can't find its compiler: the lines above say why. If Apple's command line tools are missing: xcode-select --install"
  export CC CXX SDKROOT
  version="$("$CC" -dumpversion)"
  [ "${version%%.*}" -ge 15 ] || die "Apple's command line tools 15 or later are needed (Azahar doesn't build with older ones), and this Mac has $version."
  # El CMake que se baja de su web se queda en Aplicaciones, sin entrar en el PATH.
  command -v cmake > /dev/null || PATH="$PATH:/Applications/CMake.app/Contents/bin"
  command -v cmake > /dev/null || die "CMake is missing: brew install cmake, or put its app (https://cmake.org/download) in Applications."
  mkdir "$1" 2> /dev/null || die "Can't create '$1': the work folder has to be a new one."
  work="$(CDPATH='' cd "$1" && pwd)"
  mkdir "$work/pkg"
}

# Un archivo de internet, solo si su huella es la que se espera.
download() { # url sha256 destino
  curl -fsSL --retry 3 -o "$3" "$1"
  echo "$2  $3" | shasum -a 256 -c - || die "What was downloaded from $1 isn't the expected file."
}

# Un commit concreto, sin historia. Con sha1, que es como los da GitHub: Git 3 crea los repositorios con sha256.
checkout() { # repo commit carpeta
  git -c init.defaultBranch=main init -q --object-format=sha1 "$3"
  git -C "$3" fetch -q --depth 1 "$1" "$2"
  git -C "$3" checkout -q FETCH_HEAD
}

# Pone los parches al código, en el orden en que se le dan. Si uno no se aplica, no sigue.
apply_patches() { # código parches…
  local code="$1" patch
  shift
  for patch in "$@"; do
    [ -e "$patch" ] || continue # si no hay ninguno, bash deja el patrón tal cual
    # El código de Azahar viene sin git: con el límite, no lo toma por parte de un repositorio de más arriba.
    GIT_CEILING_DIRECTORIES="$work" git -C "$code" apply --whitespace=nowarn "$patch"
  done
}

# CMake con Ninja, si está, o con el make de Xcode. Sin mirar lo que haya de Homebrew, MacPorts o instalado a mano: el
# núcleo no puede acabar usando una biblioteca que solo tenga este Mac.
configure() { # código destino opciones…
  local from="$1" to="$2" tool
  shift 2
  if tool="$(command -v ninja)"; then set -- -G Ninja "-DCMAKE_MAKE_PROGRAM=$tool" "$@"; else set -- -G 'Unix Makefiles' "$@"; fi
  cmake -S "$from" -B "$to" -DCMAKE_BUILD_TYPE=Release "-DCMAKE_OSX_ARCHITECTURES=$arch" \
    '-DCMAKE_IGNORE_PREFIX_PATH=/opt/homebrew;/opt/local;/usr/local' -DCMAKE_POLICY_VERSION_MINIMUM=3.5 "$@"
}

# Deja una biblioteca en pkg/, sin símbolos internos y firmada (en Apple Silicon, sin firma no carga). No la da por buena si
# usa algo que no trae macOS, como una biblioteca de Homebrew, o si pide un macOS más nuevo.
finish_library() { # archivo
  local name library why other minos
  name="$(basename "$1")"
  library="$work/pkg/$name"
  cp "$1" "$library"
  why="$(strip -x "$library" 2>&1)" || die "Can't strip the symbols of $name: $why"
  why="$(codesign --force --sign - "$library" 2>&1)" || die "Can't sign $name: $why"
  other="$(otool -L "$library" | sed -n 's/^[[:space:]]*\(.*\) (compatibility version .*/\1/p' | grep -vE '^(/usr/lib/|/System/Library/)' |
    grep -vxF "$(otool -D "$library" | tail -n 1)" || true)"
  [ -z "$other" ] || die "$name uses libraries that don't come with macOS: $other. It isn't packaged."
  minos="$(vtool -show-build "$library" | awk '$1 == "minos" || $1 == "version" { print $2; exit }')" # «version», en las de Intel más viejas
  [ -n "$minos" ] || die "$name doesn't say which macOS it needs. It isn't packaged."
  [ "$(printf '%s\n%s\n' "$minos" "$MACOSX_DEPLOYMENT_TARGET" | sort -t. -k1,1n -k2,2n | tail -1)" = "$MACOSX_DEPLOYMENT_TARGET" ] ||
    die "$name needs macOS $minos, and the app opens from $MACOSX_DEPLOYMENT_TARGET on. It isn't packaged."
  echo "== $name: $(lipo -archs "$library"), macOS $minos or later"
}
