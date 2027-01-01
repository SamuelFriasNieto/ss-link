// PROTOTIPO (#544). Anfitrión libretro: lo que hacen libretro.ts, core-options.ts y memory-map.ts con koffi.
// Un proceso, un juego: el núcleo es global, y esto también.
use crate::clock;
use crate::gl::{Gl, HwRender};
use crate::pace::{self, Pace};
use libloading::Library;
use std::cell::{Cell, RefCell};
use std::ffi::{c_char, c_void, CStr, CString};
use std::ptr::{addr_of_mut, null, null_mut};
use std::sync::atomic::{AtomicBool, Ordering};

#[repr(C)]
struct SystemInfo { name: *const c_char, version: *const c_char, extensions: *const c_char, need_fullpath: bool, block_extract: bool }
#[repr(C)]
struct GameInfo { path: *const c_char, data: *const c_void, size: usize, meta: *const c_char }
#[repr(C)]
#[derive(Default)]
struct AvInfo { base_width: u32, base_height: u32, max_width: u32, max_height: u32, aspect: f32, fps: f64, sample_rate: f64 }
#[repr(C)]
struct Variable { key: *const c_char, value: *const c_char }

/// retro_log_callback. En C lleva lo que haya que meter en el texto, sin decir cuánto: aquí solo se mira lo primero.
type Log = unsafe extern "C" fn(level: i32, text: *const c_char, first: *const c_char);
#[repr(C)]
struct LogCallback { log: Option<Log> }

/// retro_memory_descriptor y retro_memory_map: un trozo de la memoria de la consola y dónde lo tiene el núcleo.
#[repr(C)]
struct Descriptor { flags: u64, ptr: *mut u8, offset: usize, start: usize, select: usize, disconnect: usize, len: usize, addrspace: *const c_char }
#[repr(C)]
struct MemoryMap { descriptors: *const Descriptor, count: u32 }

/// Un trozo, por la dirección que ve el juego.
struct Zone { address: usize, at: *mut u8, len: usize }
/// Más trozos que estos no los tiene ninguna consola: con un número disparatado no se sigue leyendo memoria.
const MAX_ZONES: u32 = 256;

/// Los trozos que anuncia un núcleo (`SET_MEMORY_MAPS`). Se copian: la lista solo vale durante la llamada.
unsafe fn read_memory_map(map: *const MemoryMap) -> Vec<Zone> {
    if map.is_null() || (*map).descriptors.is_null() || (*map).count > MAX_ZONES {
        return vec![];
    }
    std::slice::from_raw_parts((*map).descriptors, (*map).count as usize).iter()
        .filter(|d| !d.ptr.is_null() && d.len > 0)
        .map(|d| Zone { address: d.start, at: d.ptr.add(d.offset), len: d.len })
        .collect()
}

/// Cómo vienen los píxeles. El primero es el de libretro si el núcleo no pide otro.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Format { Rgb1555, Xrgb8888, Rgb565 }
impl Format {
    /// Los que acepta la app (`RETRO_ENVIRONMENT_SET_PIXEL_FORMAT`).
    fn asked(n: i32) -> Option<Format> {
        match n { 1 => Some(Format::Xrgb8888), 2 => Some(Format::Rgb565), _ => None }
    }
    fn bytes(self) -> usize { if self == Format::Xrgb8888 { 4 } else { 2 } }
    /// Una línea de la imagen, en RGBA.
    fn to_rgba(self, line: &[u8], out: &mut [u8]) {
        let short = |c: &[u8]| u16::from_le_bytes([c[0], c[1]]);
        match self {
            Format::Xrgb8888 => for (o, c) in out.chunks_exact_mut(4).zip(line.chunks_exact(4)) {
                let c = u32::from_le_bytes([c[0], c[1], c[2], c[3]]);
                o.copy_from_slice(&(0xff000000 | (c & 0xff00) | ((c & 0xff) << 16) | ((c >> 16) & 0xff)).to_le_bytes());
            },
            Format::Rgb565 => for (o, c) in out.chunks_exact_mut(4).zip(line.chunks_exact(2).map(short)) {
                o.copy_from_slice(&[((c >> 11) << 3) as u8, (((c >> 5) & 0x3f) << 2) as u8, ((c & 0x1f) << 3) as u8, 255]);
            },
            Format::Rgb1555 => for (o, c) in out.chunks_exact_mut(4).zip(line.chunks_exact(2).map(short)) {
                o.copy_from_slice(&[(((c >> 10) & 0x1f) << 3) as u8, (((c >> 5) & 0x1f) << 3) as u8, ((c & 0x1f) << 3) as u8, 255]);
            },
        }
    }
}

#[derive(Default)]
pub struct Input { pub buttons: u32, pub x: i16, pub y: i16, pub pressed: i16, pub sx: i16, pub sy: i16 }

/// Lo que comparten las llamadas del núcleo y quien lo maneja, siempre en el hilo del motor.
struct State {
    system: CString,
    save: CString,
    options: Vec<(CString, CString)>,
    message: Option<String>,
    format: Format,
    zones: Vec<Zone>,
    /// La zona horaria que ve el núcleo (clock.rs).
    west: Option<i32>,
    drawing: bool,
    input: Input,
    frame: Vec<u8>,
    size: Option<(u32, u32)>,
    audio: Vec<i16>,
    /// Para que el núcleo dibuje con OpenGL (ADR 0070). Sin él, por software.
    gl: Option<Gl>,
    /// Con OpenGL: el núcleo ha dibujado una imagen de `size` y falta traerla.
    rendered: bool,
}
impl State {
    fn new(system: &str, save: &str, options: &[&str]) -> State {
        let c = |s: &str| CString::new(s).unwrap();
        State {
            system: c(system), save: c(save), options: options.chunks(2).map(|p| (c(p[0]), c(p[1]))).collect(), message: None,
            format: Format::Rgb1555, zones: vec![], west: None, drawing: true, input: Input::default(), frame: vec![], size: None, audio: vec![], gl: None, rendered: false,
        }
    }
}
/// El juego no avanza: la app está en segundo plano (solo en Android).
pub static PAUSED: AtomicBool = AtomicBool::new(false);
static mut STATE: Option<State> = None;
fn state() -> &'static mut State {
    unsafe { (*addr_of_mut!(STATE)).as_mut().expect("sin núcleo") }
}

/// Lo que cuenta el núcleo, si es un error. Lo demás no lo lee nadie, y melonDS DS cuenta algo en cada fotograma.
fn said(level: i32, text: &CStr, first: Option<&CStr>) -> Option<String> {
    const ERROR: i32 = 3;
    if level < ERROR { return None }
    let whole = if text.to_bytes().starts_with(b"%s") { first? } else { text };
    Some(whole.to_string_lossy().trim_end().into())
}
unsafe extern "C" fn log(level: i32, text: *const c_char, first: *const c_char) {
    if text.is_null() { return }
    let text = CStr::from_ptr(text);
    // `first` solo es un texto si es lo que pide el principio; si no, puede ser cualquier cosa.
    let first = (text.to_bytes().starts_with(b"%s") && !first.is_null()).then(|| CStr::from_ptr(first));
    if let Some(text) = said(level, text, first) { eprintln!("núcleo: {text}") }
}

unsafe extern "C" fn environment(cmd: u32, data: *mut c_void) -> bool {
    let s = state();
    if data.is_null() {
        return false;
    }
    match cmd & 0xffff {
        3 => *(data as *mut bool) = true, // GET_CAN_DUPE
        6 => {
            let text = *(data as *const *const c_char); // SET_MESSAGE
            if text.is_null() {
                return false;
            }
            s.message = Some(CStr::from_ptr(text).to_string_lossy().into());
        }
        9 => *(data as *mut *const c_char) = s.system.as_ptr(),
        31 => *(data as *mut *const c_char) = s.save.as_ptr(),
        10 => match Format::asked(*(data as *const i32)) {
            Some(format) => s.format = format,
            None => return false,
        },
        16 => {} // SET_VARIABLES: hay que aceptarlo, o melonDS DS arranca sin JIT
        27 => (*(data as *mut LogCallback)).log = Some(log), // GET_LOG_INTERFACE
        36 => s.zones = read_memory_map(data.cast()),
        15 => {
            let v = &mut *(data as *mut Variable);
            if v.key.is_null() {
                return false;
            }
            match s.options.iter().find(|(k, _)| k.as_c_str() == CStr::from_ptr(v.key)) {
                Some((_, value)) => v.value = value.as_ptr(),
                None => return false,
            }
        }
        14 => return s.gl.as_mut().is_some_and(|gl| gl.accept(&mut *(data as *mut HwRender))), // SET_HW_RENDER
        47 => *(data as *mut i32) = 2 | i32::from(s.drawing), // GET_AUDIO_VIDEO_ENABLE
        _ => return false,
    }
    true
}

unsafe extern "C" fn video(data: *const c_void, width: u32, height: u32, pitch: usize) {
    let s = state();
    if !s.drawing || data.is_null() || width == 0 {
        return;
    }
    if s.gl.as_ref().is_some_and(Gl::active) {
        (s.size, s.rendered) = (Some((width, height)), true); // se trae cuando `retro_run` haya vuelto
        return;
    }
    let (w, h) = (width as usize, height as usize);
    s.frame.resize(w * h * 4, 0);
    for (y, out) in s.frame.chunks_exact_mut(w * 4).enumerate() {
        s.format.to_rgba(std::slice::from_raw_parts((data as *const u8).add(y * pitch), w * s.format.bytes()), out);
    }
    s.size = Some((width, height));
}
unsafe extern "C" fn sample(l: i16, r: i16) {
    state().audio.extend([l, r]);
}
unsafe extern "C" fn batch(data: *const i16, frames: usize) -> usize {
    if !data.is_null() {
        state().audio.extend_from_slice(std::slice::from_raw_parts(data, frames * 2));
    }
    frames
}
unsafe extern "C" fn poll() {}
unsafe extern "C" fn input(port: u32, device: u32, index: u32, id: u32) -> i16 {
    let i = &state().input;
    match (port, device, index, id) {
        (0, 1, _, 0..=15) => ((i.buttons >> id) & 1) as i16,
        (0, 6, _, 0) => i.x,
        (0, 6, _, 1) => i.y,
        (0, 6, _, 2) => i.pressed,
        (0, 5, 0, 0) => i.sx,
        (0, 5, 0, 1) => i.sy,
        _ => 0,
    }
}

/// Lo que ha pasado, con el motivo que da el sistema: el texto de libloading no lo lleva.
fn why(e: libloading::Error) -> String {
    match std::error::Error::source(&e) { Some(cause) => format!("{e}: {cause}"), None => e.to_string() }
}

pub struct Core { lib: Library, rom: Vec<u8>, loaded: bool, pub name: String, pub version: String, pub need_fullpath: bool, ram: Cell<(*mut u8, usize)>, ran: Cell<bool>, inside: Cell<std::time::Duration>, pace: Pace,
    /// Con OpenGL, tras cargar el juego y hasta el primer fotograma: ver `wake`.
    asleep: Cell<bool>,
    /// Dónde está cada función del núcleo que ya se ha usado.
    found: RefCell<Vec<(&'static [u8], *const c_void)>>,
}

macro_rules! call {
    ($core:expr, $name:literal, fn($($t:ty),*) $(-> $r:ty)?, $($a:expr),*) => {
        unsafe { std::mem::transmute::<*const c_void, unsafe extern "C" fn($($t),*) $(-> $r)?>($core.function($name))($($a),*) }
    };
}

impl Core {
    pub fn open(dll: &str, system: &str, save: &str, options: Vec<String>, gl: Option<Gl>) -> Result<Core, String> {
        let options: Vec<&str> = options.iter().map(String::as_str).collect();
        unsafe { STATE = Some(State { gl, ..State::new(system, save, &options) }) };
        pace::mine();
        // Los perfiles de los núcleos nombran los de Windows.
        let dll = if cfg!(target_os = "android") { dll.replace("_libretro.dll", "_libretro_android.so") } else { dll.to_string() };
        let lib = unsafe { Library::new(dll) }.map_err(why)?;
        let mut core = Core { lib, rom: vec![], loaded: false, name: String::new(), version: String::new(), need_fullpath: false, ram: Cell::new((null_mut(), 0)), ran: Cell::new(false), inside: Cell::default(), pace: Pace::new(), asleep: Cell::new(false), found: RefCell::default() };
        call!(core, b"retro_set_environment", fn(unsafe extern "C" fn(u32, *mut c_void) -> bool), environment);
        call!(core, b"retro_init", fn(),);
        call!(core, b"retro_set_video_refresh", fn(unsafe extern "C" fn(*const c_void, u32, u32, usize)), video);
        call!(core, b"retro_set_audio_sample", fn(unsafe extern "C" fn(i16, i16)), sample);
        call!(core, b"retro_set_audio_sample_batch", fn(unsafe extern "C" fn(*const i16, usize) -> usize), batch);
        call!(core, b"retro_set_input_poll", fn(unsafe extern "C" fn()), poll);
        call!(core, b"retro_set_input_state", fn(unsafe extern "C" fn(u32, u32, u32, u32) -> i16), input);
        let mut info = SystemInfo { name: null(), version: null(), extensions: null(), need_fullpath: false, block_extract: false };
        call!(core, b"retro_get_system_info", fn(*mut SystemInfo), &mut info);
        let text = |p: *const c_char| if p.is_null() { String::new() } else { unsafe { CStr::from_ptr(p) }.to_string_lossy().into() };
        (core.name, core.version, core.need_fullpath) = (text(info.name), text(info.version), info.need_fullpath);
        Ok(core)
    }
    pub fn load(&mut self, path: &str, rom: Option<Vec<u8>>) -> Result<Option<[f64; 4]>, String> {
        let c_path = CString::new(path).unwrap();
        let mut game = GameInfo { path: c_path.as_ptr(), data: null(), size: 0, meta: null() };
        if !self.need_fullpath {
            let Some(rom) = rom.or_else(|| std::fs::read(path).ok()) else { return Ok(None) };
            self.rom = rom; // el núcleo puede leerla en sitio mientras dure la partida
            (game.data, game.size) = (self.rom.as_ptr().cast(), self.rom.len());
        }
        self.loaded = call!(self, b"retro_load_game", fn(*const GameInfo) -> bool, &game);
        if !self.loaded {
            return Ok(None);
        }
        let mut av = AvInfo::default();
        call!(self, b"retro_get_system_av_info", fn(*mut AvInfo), &mut av);
        if let Some(gl) = state().gl.as_mut().filter(|gl| gl.active()) {
            gl.start(av.base_width, av.base_height)?;
            self.asleep.set(true);
        }
        Ok(Some([av.fps, av.sample_rate, av.base_width.into(), av.base_height.into()]))
    }
    /// Buscarla cuesta más que casi todo lo que se le pide, y la memoria del juego se lee miles de veces por segundo: solo la primera vez.
    fn function(&self, name: &'static [u8]) -> *const c_void {
        let mut found = self.found.borrow_mut();
        if let Some((_, at)) = found.iter().find(|(n, _)| *n == name) { return *at }
        let at = *unsafe { self.lib.get::<*const c_void>(name) }.expect("falta una función en el núcleo");
        found.push((name, at));
        at
    }
    pub fn message(&self) -> Option<String> { state().message.clone() }
    pub fn input(&self, i: Input) { state().input = i }
    /// El tamaño de la imagen nueva, si la hay.
    pub fn run(&self, draw: bool) -> Result<Option<(u32, u32)>, String> {
        if PAUSED.load(Ordering::Relaxed) {
            std::thread::sleep(std::time::Duration::from_millis(100)); // sin esto, el motor seguiría dando vueltas y gastando batería
            return Ok(None);
        }
        self.ran.set(true);
        self.asleep.set(false);
        let s = state();
        s.drawing = draw;
        (s.size, s.rendered) = (None, false);
        self.ram.set((null_mut(), 0));
        let west = s.west;
        let from = std::time::Instant::now();
        clock::during(west, || call!(self, b"retro_run", fn(),));
        self.inside.set(self.inside.get() + from.elapsed());
        let s = state();
        if let (true, Some((width, height)), Some(gl)) = (s.rendered, s.size, s.gl.as_mut()) {
            gl.read(width, height, &mut s.frame)?;
        }
        Ok(s.size)
    }
    /// Con OpenGL, el núcleo no arranca la consola hasta el primer fotograma, y entonces borra su RAM y le da la partida al
    /// cartucho. Quien vaya a tocar la consola antes necesita ese fotograma: se da aquí, sin imagen ni sonido. Nunca al cargar
    /// ni al escribir la partida: el juego arrancaría sin ella.
    fn wake(&self) {
        if self.asleep.get() {
            let _ = self.run(false); // sin imagen no hay nada que pueda fallar
            state().audio.clear();
        }
    }
    /// Lo que ha tardado el motor en atender un mensaje, por si en él ha emulado algo.
    pub fn worked(&mut self, took: std::time::Duration) {
        if self.ran.take() { self.pace.batch(took, self.inside.take()) }
    }
    pub fn take_audio(&self) -> Vec<i16> { std::mem::take(&mut state().audio) }
    pub fn take_frame(&self) -> Vec<u8> { std::mem::take(&mut state().frame) }
    /// La RAM se pide una vez por fotograma: el núcleo escribe una línea por consola cada vez, y se lee cientos de veces por segundo.
    pub fn memory(&self, id: u32) -> Option<&mut [u8]> {
        if id == 2 {
            self.wake();
        }
        if id == 2 && self.ram.get().0.is_null() {
            self.ram.set(self.block(id));
        }
        let (at, size) = if id == 2 { self.ram.get() } else { self.block(id) };
        (!at.is_null() && size > 0).then(|| unsafe { std::slice::from_raw_parts_mut(at, size) })
    }
    fn block(&self, id: u32) -> (*mut u8, usize) {
        let at = call!(self, b"retro_get_memory_data", fn(u32) -> *mut u8, id);
        let size = call!(self, b"retro_get_memory_size", fn(u32) -> usize, id);
        (at, size)
    }
    pub fn serialize(&self) -> Option<Vec<u8>> {
        if !self.loaded {
            return None;
        }
        self.wake();
        let mut out = vec![0u8; call!(self, b"retro_serialize_size", fn() -> usize,)];
        (!out.is_empty() && call!(self, b"retro_serialize", fn(*mut c_void, usize) -> bool, out.as_mut_ptr().cast(), out.len())).then_some(out)
    }
    pub fn unserialize(&mut self, data: &[u8]) -> bool {
        if self.loaded && !data.is_empty() {
            self.wake();
        }
        self.ram.set((null_mut(), 0));
        self.pace.look_again();
        self.loaded && !data.is_empty() && call!(self, b"retro_unserialize", fn(*const c_void, usize) -> bool, data.as_ptr().cast(), data.len())
    }
    // Lo que nuestro Azahar añade a libretro (tools/core/azahar/LEEME.md): la memoria por las direcciones del juego, y la hora.
    pub fn game_read(&self, address: u32, length: u32) -> Option<Vec<u8>> {
        let mut out = vec![0u8; length as usize];
        call!(self, b"sslink_read", fn(u32, *mut u8, u32) -> bool, address, out.as_mut_ptr(), length).then_some(out)
    }
    pub fn game_write(&self, address: u32, data: &[u8]) -> bool {
        call!(self, b"sslink_write", fn(u32, *const u8, u32) -> bool, address, data.as_ptr(), data.len() as u32)
    }
    pub fn game_regions(&self, max: u32) -> Vec<u32> {
        let mut out = vec![0u32; max as usize * 2];
        let n = call!(self, b"sslink_regions", fn(*mut u32, u32) -> u32, out.as_mut_ptr(), max).min(max);
        out.truncate(n as usize * 2);
        out
    }
    /// La hora de los demás núcleos: en qué zona horaria creen estar. None: la del equipo.
    pub fn set_zone(&self, west: Option<i32>) {
        state().west = west;
        clock::set(west);
    }
    /// Los trozos de memoria que anuncia el núcleo: dirección y largo de cada uno, seguidos.
    pub fn zones(&self) -> Vec<usize> { state().zones.iter().flat_map(|z| [z.address, z.len]).collect() }
    /// Un trozo por su número. Vale hasta que el núcleo anuncie otros o se descargue.
    pub fn zone(&self, index: usize) -> Option<&mut [u8]> {
        state().zones.get(index).map(|z| unsafe { std::slice::from_raw_parts_mut(z.at, z.len) })
    }
    pub fn set_clock(&self, ms: u64) -> bool { call!(self, b"sslink_set_clock", fn(u64) -> bool, ms) }
    pub fn set_sound_slowdown(&self, times: f64) -> bool { call!(self, b"sslink_set_sound_slowdown", fn(f64) -> bool, times) }
    /// El núcleo ha aceptado OpenGL y dibuja con él.
    pub fn uses_gl(&self) -> bool { state().gl.as_ref().is_some_and(Gl::active) }
    pub fn unload(&mut self) {
        if let Some(gl) = state().gl.as_mut() {
            gl.stop();
        }
        if self.loaded {
            call!(self, b"retro_unload_game", fn(),);
        }
        self.loaded = false;
        state().zones.clear();
        call!(self, b"retro_deinit", fn(),);
        state().gl = None;
        self.rom = vec![];
    }
}

/// Windows frena un proceso con ventana cuando le parece que no importa; con el motor dentro, eso frena el juego.
#[cfg(windows)]
pub fn full_speed() {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcess() -> *mut c_void;
        fn SetProcessInformation(process: *mut c_void, class: i32, info: *const u32, size: u32) -> i32;
    }
    const POWER_THROTTLING: i32 = 4;
    let state: [u32; 3] = [1, 1 | 4, 0]; // versión; velocidad y resolución del reloj, las dos sin freno
    if unsafe { SetProcessInformation(GetCurrentProcess(), POWER_THROTTLING, state.as_ptr(), 12) } == 0 { eprintln!("no se pudo quitar el freno de Windows") }
}
#[cfg(not(windows))]
pub fn full_speed() {}

/// cpu-placement.ts (ADR 0027): un procesador lógico por núcleo físico. Es de todo el proceso.
#[cfg(windows)]
pub fn separate_threads() -> u32 {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcess() -> *mut c_void;
        fn GetSystemCpuSetInformation(info: *mut u8, len: u32, returned: *mut u32, process: *mut c_void, flags: u32) -> i32;
        fn SetProcessDefaultCpuSets(process: *mut c_void, ids: *const u32, count: u32) -> i32;
    }
    unsafe {
        let me = GetCurrentProcess();
        let mut len = 0;
        GetSystemCpuSetInformation(null_mut(), 0, &mut len, me, 0);
        let mut list = vec![0u8; len as usize];
        if GetSystemCpuSetInformation(list.as_mut_ptr(), len, &mut len, me, 0) == 0 {
            return 0;
        }
        let word = |at: usize| u32::from_le_bytes(list[at..at + 4].try_into().unwrap());
        let (mut ids, mut seen, mut shared, mut at) = (vec![], std::collections::HashSet::new(), false, 0);
        while at + 32 <= list.len() {
            let size = word(at) as usize;
            if size < 32 {
                break;
            }
            if word(at + 4) == 0 {
                if seen.insert((list[at + 12], list[at + 13], list[at + 15])) { ids.push(word(at + 8)) } else { shared = true }
            }
            at += size;
        }
        if shared && ids.len() > 1 && SetProcessDefaultCpuSets(me, ids.as_ptr(), ids.len() as u32) != 0 { ids.len() as u32 } else { 0 }
    }
}
#[cfg(not(windows))]
pub fn separate_threads() -> u32 { 0 }

// Lo que en Electron prueban memory-map.test.ts, core-options.test.ts y native-copy.test.ts. Con los núcleos de verdad, pruebas.mjs.
#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Mutex, MutexGuard};

    /// El estado es de todo el proceso, y los tests corren a la vez: de uno en uno.
    static ONE: Mutex<()> = Mutex::new(());
    fn fresh() -> MutexGuard<'static, ()> {
        let guard = ONE.lock().unwrap_or_else(|e| e.into_inner());
        unsafe { STATE = Some(State::new("sistema", "partidas", &["modo", "rápido"])) };
        guard
    }
    fn ask<T>(cmd: u32, data: &mut T) -> bool { unsafe { environment(cmd, (data as *mut T).cast()) } }

    #[test]
    fn colores_de_32_bits_sin_lo_que_sobra_al_final_de_cada_linea() {
        let _g = fresh();
        assert!(ask(10, &mut 1i32));
        // 2x2, con un píxel de relleno en cada línea
        let from: [u32; 6] = [0x00ff0000, 0x0000ff00, 0xdead, 0x000000ff, 0x00123456, 0xdead];
        unsafe { video(from.as_ptr().cast(), 2, 2, 12) };
        assert_eq!(state().size, Some((2, 2)));
        assert_eq!(state().frame, [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0x12, 0x34, 0x56, 255]);
    }

    #[test]
    fn colores_de_16_bits() {
        let _g = fresh();
        assert!(ask(10, &mut 2i32));
        let from: [u16; 3] = [0xf800, 0x07e0, 0x001f];
        unsafe { video(from.as_ptr().cast(), 3, 1, 6) };
        assert_eq!(state().frame, [248, 0, 0, 255, 0, 252, 0, 255, 0, 0, 248, 255]);
        assert!(!ask(10, &mut 0i32), "un formato que no sabe leer se rechaza");
    }

    #[test]
    fn un_fotograma_que_no_se_dibuja_no_da_imagen() {
        let _g = fresh();
        state().drawing = false;
        unsafe { video([0u16; 1].as_ptr().cast(), 1, 1, 2) };
        assert_eq!(state().size, None);
        let mut wanted = 0i32;
        assert!(ask(47, &mut wanted));
        assert_eq!(wanted, 2, "solo el sonido");
    }

    #[test]
    fn contesta_a_las_opciones_que_se_han_puesto_y_solo_a_esas() {
        let _g = fresh();
        let mut v = Variable { key: c"modo".as_ptr(), value: null() };
        assert!(ask(15, &mut v));
        assert_eq!(unsafe { CStr::from_ptr(v.value) }.to_str(), Ok("rápido"));
        v = Variable { key: c"otra".as_ptr(), value: null() };
        assert!(!ask(15, &mut v));
        assert!(v.value.is_null());
        assert!(!unsafe { environment(15, null_mut()) }, "sin sitio donde contestar");
    }

    #[test]
    fn copia_los_trozos_de_memoria_que_anuncia_el_nucleo() {
        let _g = fresh();
        let mut memory = [0u8; 48];
        memory[40] = 7;
        let d = |ptr: *mut u8, offset, start, len| Descriptor { flags: 0, ptr, offset, start, select: 0, disconnect: 0, len, addrspace: null() };
        let at = memory.as_mut_ptr();
        // el que no tiene memoria y el vacío no cuentan
        let list = [d(at, 0, 0x0300_0000, 32), d(null_mut(), 0, 0x0e00_0000, 16), d(at, 32, 0x0200_0000, 16), d(at, 0, 0x0400_0000, 0)];
        assert!(ask(36, &mut MemoryMap { descriptors: list.as_ptr(), count: 4 }));
        assert_eq!(state().zones.iter().map(|z| (z.address, z.len)).collect::<Vec<_>>(), [(0x0300_0000, 32), (0x0200_0000, 16)]);
        assert_eq!(unsafe { *state().zones[1].at.add(8) }, 7);

        assert!(ask(36, &mut MemoryMap { descriptors: list.as_ptr(), count: MAX_ZONES + 1 }));
        assert!(state().zones.is_empty(), "un número disparatado no se lee");
        assert!(ask(36, &mut MemoryMap { descriptors: null(), count: 1 }));
        assert!(state().zones.is_empty());
    }

    /// Lo mismo que cpu-placement.test.ts, contra lo que Windows dice por otro lado.
    #[cfg(windows)]
    #[test]
    fn un_procesador_logico_por_nucleo_fisico() {
        let asked = std::process::Command::new("powershell")
            .args(["-NoProfile", "-Command", "$c = Get-CimInstance Win32_Processor; ($c | Measure-Object NumberOfCores -Sum).Sum; ($c | Measure-Object NumberOfLogicalProcessors -Sum).Sum"])
            .output().unwrap();
        let said = String::from_utf8(asked.stdout).unwrap();
        let [physical, logical] = said.split_whitespace().map(|n| n.parse::<u32>().unwrap()).collect::<Vec<_>>()[..] else { panic!("{said}") };
        assert_eq!(separate_threads(), if physical > 1 && logical > physical { physical } else { 0 });
    }

    #[test]
    fn sin_opengl_se_le_dice_que_no_al_nucleo() {
        let _g = fresh();
        let mut wanted = [3u64, 0, 0, 0, 4 << 32, 3, 0, 0];
        assert!(!ask(14, &mut wanted));
    }

    #[test]
    fn el_nucleo_tiene_a_quien_contarle_las_cosas_y_solo_se_escuchan_los_errores() {
        let _g = fresh();
        let mut log = LogCallback { log: None };
        assert!(ask(27, &mut log)); // si no, melonDS DS lo escribe todo: una línea por fotograma
        unsafe { log.log.unwrap()(0, c"%s\n".as_ptr(), c"sin importancia".as_ptr()) };
        assert_eq!(said(1, c"%s\n", Some(c"cuidado")), None);
        assert_eq!(said(3, c"%s\n", Some(c"se ha roto\n")).as_deref(), Some("se ha roto"));
        assert_eq!(said(3, c"se ha roto", None).as_deref(), Some("se ha roto"));
    }

    #[test]
    fn los_botones_el_dedo_y_el_joystick() {
        let _g = fresh();
        state().input = Input { buttons: 1 << 8 | 1, x: -5, y: 6, pressed: 1, sx: 100, sy: -100 };
        let ask = |device, index, id| unsafe { input(0, device, index, id) };
        assert_eq!([ask(1, 0, 0), ask(1, 0, 1), ask(1, 0, 8)], [1, 0, 1]);
        assert_eq!([ask(6, 0, 0), ask(6, 0, 1), ask(6, 0, 2)], [-5, 6, 1]);
        assert_eq!([ask(5, 0, 0), ask(5, 0, 1), ask(5, 1, 0)], [100, -100, 0]);
        assert_eq!(unsafe { input(1, 1, 0, 0) }, 0, "solo hay un mando");
    }

    #[test]
    fn cada_formato_de_imagen_acaba_en_rgba() {
        let rgba = |format: Format, line: &[u8]| { let mut out = vec![0; line.len() / format.bytes() * 4]; format.to_rgba(line, &mut out); out };
        assert_eq!(rgba(Format::Xrgb8888, &[0x33, 0x22, 0x11, 0, 0xff, 0, 0, 0]), [0x11, 0x22, 0x33, 255, 0, 0, 255, 255]);
        assert_eq!(rgba(Format::Rgb565, &0xf800u16.to_le_bytes()), [248, 0, 0, 255]);
        assert_eq!(rgba(Format::Rgb565, &0x07e0u16.to_le_bytes()), [0, 252, 0, 255]);
        assert_eq!(rgba(Format::Rgb1555, &0x7c00u16.to_le_bytes()), [248, 0, 0, 255]);
        assert_eq!(rgba(Format::Rgb1555, &0x03e0u16.to_le_bytes()), [0, 248, 0, 255]);
        assert_eq!(rgba(Format::Rgb1555, &0x001fu16.to_le_bytes()), [0, 0, 248, 255]);
    }

    #[test]
    fn acepta_que_el_nucleo_anuncie_sus_opciones() {
        let _g = fresh();
        assert!(ask(16, &mut Variable { key: null(), value: null() })); // si no, melonDS DS arranca sin JIT
        assert!(!unsafe { environment(16, null_mut()) });
    }

    #[test]
    fn la_imagen_se_pide_solo_en_los_fotogramas_que_se_van_a_ver_y_el_sonido_siempre() {
        let _g = fresh();
        let mut answer = -1i32;
        assert!(ask(47 | 0x10000, &mut answer));
        assert_eq!(answer, 3);
        state().drawing = false;
        assert!(ask(47 | 0x10000, &mut answer));
        assert_eq!(answer, 2);
    }

    #[test]
    fn solo_acepta_los_formatos_de_imagen_que_sabe_leer() {
        let _g = fresh();
        assert!(!ask(10, &mut 0i32));
        assert!(!ask(10, &mut 9i32));
        assert_eq!(state().format, Format::Rgb1555);
        assert!(ask(10, &mut 2i32));
        assert_eq!(state().format, Format::Rgb565);
    }

    #[test]
    fn la_imagen_salta_lo_que_sobra_al_final_de_cada_linea() {
        let _g = fresh();
        state().format = Format::Rgb565;
        let red = 0xf800u16;
        let lines = [red, 0, 0xffff, 0, red, 0xffff]; // dos de dos píxeles, y uno de relleno
        unsafe { video(lines.as_ptr().cast(), 2, 2, 6) };
        assert_eq!(state().size, Some((2, 2)));
        assert_eq!(state().frame, [248, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 248, 0, 0, 255]);
    }
}
