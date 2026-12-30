// PROTOTIPO (#544). Anfitrión libretro: lo que hacen libretro.ts y core-options.ts con koffi, para melonDS DS por software.
// Un proceso, un juego: el núcleo es global, y esto también.
use libloading::Library;
use std::cell::Cell;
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

#[derive(Default)]
pub struct Input { pub buttons: u32, pub x: i16, pub y: i16, pub pressed: i16, pub sx: i16, pub sy: i16 }

/// Lo que comparten las llamadas del núcleo y quien lo maneja, siempre en el hilo del motor.
struct State {
    system: CString,
    save: CString,
    options: Vec<(CString, CString)>,
    message: Option<String>,
    xrgb: bool,
    drawing: bool,
    input: Input,
    frame: Vec<u8>,
    size: Option<(u32, u32)>,
    audio: Vec<i16>,
}
/// El juego no avanza: la app está en segundo plano (solo en Android).
pub static PAUSED: AtomicBool = AtomicBool::new(false);
static mut STATE: Option<State> = None;
fn state() -> &'static mut State {
    unsafe { (*addr_of_mut!(STATE)).as_mut().expect("sin núcleo") }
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
        10 => match *(data as *const i32) {
            1 => s.xrgb = true,
            2 => s.xrgb = false,
            _ => return false,
        },
        // SET_VARIABLES: hay que aceptarlo, o melonDS DS arranca sin JIT. SET_MEMORY_MAPS: la DS no lo necesita.
        16 | 36 => {}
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
        47 => *(data as *mut i32) = 2 | i32::from(s.drawing), // GET_AUDIO_VIDEO_ENABLE
        _ => return false,
    }
    true
}

unsafe extern "C" fn video(data: *const c_void, width: u32, height: u32, pitch: usize) {
    let s = state();
    if !s.drawing || data.is_null() {
        return;
    }
    let (w, h) = (width as usize, height as usize);
    s.frame.resize(w * h * 4, 0);
    for y in 0..h {
        let line = (data as *const u8).add(y * pitch);
        let out = &mut s.frame[y * w * 4..(y + 1) * w * 4];
        if s.xrgb {
            let from = std::slice::from_raw_parts(line as *const u32, w);
            for (o, c) in out.chunks_exact_mut(4).zip(from) {
                o.copy_from_slice(&(0xff000000 | (c & 0xff00) | ((c & 0xff) << 16) | ((c >> 16) & 0xff)).to_le_bytes());
            }
        } else {
            let from = std::slice::from_raw_parts(line as *const u16, w);
            for (o, c) in out.chunks_exact_mut(4).zip(from) {
                o.copy_from_slice(&[((c >> 11) << 3) as u8, (((c >> 5) & 0x3f) << 2) as u8, ((c & 0x1f) << 3) as u8, 255]);
            }
        }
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

pub struct Core { lib: Library, rom: Vec<u8>, loaded: bool, pub name: String, pub version: String, pub need_fullpath: bool, ram: Cell<(*mut u8, usize)> }

macro_rules! call {
    ($core:expr, $name:literal, fn($($t:ty),*) $(-> $r:ty)?, $($a:expr),*) => {
        unsafe { ($core.lib.get::<unsafe extern "C" fn($($t),*) $(-> $r)?>($name).expect("falta una función en el núcleo"))($($a),*) }
    };
}

impl Core {
    pub fn open(dll: &str, system: &str, save: &str, options: Vec<String>) -> Result<Core, String> {
        let c = |s: &str| CString::new(s).unwrap();
        unsafe {
            STATE = Some(State {
                system: c(system), save: c(save), options: options.chunks(2).map(|p| (c(&p[0]), c(&p[1]))).collect(),
                message: None, xrgb: false, drawing: true, input: Input::default(), frame: vec![], size: None, audio: vec![],
            })
        };
        // Los perfiles de los núcleos nombran los de Windows.
        let dll = if cfg!(target_os = "android") { dll.replace("_libretro.dll", "_libretro_android.so") } else { dll.to_string() };
        let lib = unsafe { Library::new(dll) }.map_err(|e| e.to_string())?;
        let mut core = Core { lib, rom: vec![], loaded: false, name: String::new(), version: String::new(), need_fullpath: false, ram: Cell::new((null_mut(), 0)) };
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
    pub fn load(&mut self, path: &str, rom: Option<Vec<u8>>) -> Option<[f64; 4]> {
        let c_path = CString::new(path).unwrap();
        let mut game = GameInfo { path: c_path.as_ptr(), data: null(), size: 0, meta: null() };
        if !self.need_fullpath {
            self.rom = rom.or_else(|| std::fs::read(path).ok())?; // el núcleo puede leerla en sitio mientras dure la partida
            (game.data, game.size) = (self.rom.as_ptr().cast(), self.rom.len());
        }
        self.loaded = call!(self, b"retro_load_game", fn(*const GameInfo) -> bool, &game);
        if !self.loaded {
            return None;
        }
        let mut av = AvInfo::default();
        call!(self, b"retro_get_system_av_info", fn(*mut AvInfo), &mut av);
        Some([av.fps, av.sample_rate, av.base_width.into(), av.base_height.into()])
    }
    pub fn message(&self) -> Option<String> { state().message.clone() }
    pub fn input(&self, i: Input) { state().input = i }
    /// El tamaño de la imagen nueva, si la hay.
    pub fn run(&self, draw: bool) -> Option<(u32, u32)> {
        if PAUSED.load(Ordering::Relaxed) {
            std::thread::sleep(std::time::Duration::from_millis(100)); // sin esto, el motor seguiría dando vueltas y gastando batería
            return None;
        }
        let s = state();
        s.drawing = draw;
        s.size = None;
        self.ram.set((null_mut(), 0));
        call!(self, b"retro_run", fn(),);
        state().size
    }
    pub fn take_audio(&self) -> Vec<i16> { std::mem::take(&mut state().audio) }
    pub fn take_frame(&self) -> Vec<u8> { std::mem::take(&mut state().frame) }
    /// La RAM se pide una vez por fotograma: el núcleo escribe una línea por consola cada vez, y se lee cientos de veces por segundo.
    pub fn memory(&self, id: u32) -> Option<&mut [u8]> {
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
        let mut out = vec![0u8; call!(self, b"retro_serialize_size", fn() -> usize,)];
        (!out.is_empty() && call!(self, b"retro_serialize", fn(*mut c_void, usize) -> bool, out.as_mut_ptr().cast(), out.len())).then_some(out)
    }
    pub fn unserialize(&self, data: &[u8]) -> bool {
        self.ram.set((null_mut(), 0));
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
    pub fn set_clock(&self, ms: u64) -> bool { call!(self, b"sslink_set_clock", fn(u64) -> bool, ms) }
    pub fn unload(&mut self) {
        if self.loaded {
            call!(self, b"retro_unload_game", fn(),);
        }
        self.loaded = false;
        call!(self, b"retro_deinit", fn(),);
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
