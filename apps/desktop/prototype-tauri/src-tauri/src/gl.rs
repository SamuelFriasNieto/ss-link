// OpenGL sin ventana a la vista, para que el núcleo dibuje a más resolución que la consola (ADR 0070): hidden-gl.ts, aquí sin
// sus trucos, porque entre Rust y el núcleo no hay JavaScript. Todo en el hilo del motor, que es donde el contexto vale.
#[cfg(windows)]
pub use win::Gl;
#[cfg(not(windows))]
pub use other::Gl;

use std::ffi::{c_char, c_void};

/// retro_hw_render_callback: el núcleo dice qué quiere, y se le contesta dónde dibujar.
#[repr(C)]
pub struct HwRender {
    pub kind: i32,
    pub reset: Option<unsafe extern "C" fn()>,
    pub framebuffer: Option<unsafe extern "C" fn() -> usize>,
    pub proc: Option<unsafe extern "C" fn(*const c_char) -> *const c_void>,
    pub depth: bool,
    pub stencil: bool,
    pub bottom_left: bool,
    pub major: u32,
    pub minor: u32,
    pub cache: bool,
    pub destroy: Option<unsafe extern "C" fn()>,
    pub debug: bool,
}

#[cfg(not(windows))]
mod other {
    use super::*;
    pub struct Gl;
    impl Gl {
        pub fn open() -> Result<Gl, String> { Err("Dibujar con OpenGL solo está hecho en Windows".into()) }
        pub fn active(&self) -> bool { false }
        pub fn accept(&mut self, _wanted: &mut HwRender) -> bool { false }
        pub fn start(&mut self, _width: u32, _height: u32) -> Result<(), String> { Ok(()) }
        pub fn read(&mut self, _width: u32, _height: u32, _out: &mut Vec<u8>) -> Result<(), String> { Ok(()) }
        pub fn stop(&mut self) {}
    }
}

#[cfg(windows)]
mod win {
    use super::*;
    use std::mem::transmute;
    use std::ptr::{null, null_mut};
    use std::sync::atomic::{AtomicU32, Ordering};

    type Ptr = *mut c_void;
    #[link(name = "user32")]
    extern "system" {
        fn CreateWindowExA(ex: u32, class: *const c_char, name: *const c_char, style: u32, x: i32, y: i32, w: i32, h: i32, parent: isize, menu: Ptr, instance: Ptr, param: Ptr) -> Ptr;
        fn DestroyWindow(window: Ptr) -> i32;
        fn GetDC(window: Ptr) -> Ptr;
        fn ReleaseDC(window: Ptr, dc: Ptr) -> i32;
    }
    #[link(name = "gdi32")]
    extern "system" {
        fn ChoosePixelFormat(dc: Ptr, wanted: *const PixelFormat) -> i32;
        fn SetPixelFormat(dc: Ptr, format: i32, wanted: *const PixelFormat) -> i32;
    }
    #[link(name = "opengl32")]
    extern "system" {
        fn wglCreateContext(dc: Ptr) -> Ptr;
        fn wglMakeCurrent(dc: Ptr, context: Ptr) -> i32;
        fn wglDeleteContext(context: Ptr) -> i32;
        fn wglGetProcAddress(name: *const c_char) -> *const c_void;
        fn glReadPixels(x: i32, y: i32, w: i32, h: i32, format: u32, kind: u32, out: *mut u8);
        fn glDisable(what: u32);
        fn glBindTexture(target: u32, texture: u32);
        fn glTexImage2D(target: u32, level: i32, internal: i32, w: i32, h: i32, border: i32, format: u32, kind: u32, data: *const u8);
        fn glGenTextures(n: i32, out: *mut u32);
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetModuleHandleA(name: *const c_char) -> Ptr;
        fn GetProcAddress(module: Ptr, name: *const c_char) -> *const c_void;
    }

    /// PIXELFORMATDESCRIPTOR: 40 bytes.
    #[repr(C)]
    struct PixelFormat { size: u16, version: u16, flags: u32, kind: u8, color_bits: u8, rest: [u8; 30] }

    /// Una ventana que solo recibe mensajes: ni se ve, ni cuenta para Windows entre las que tienen que contestar.
    const HWND_MESSAGE: isize = -3;
    const WS_POPUP: u32 = 0x8000_0000;
    /// Para ventana, con OpenGL y doble búfer.
    const PIXELS: PixelFormat = PixelFormat { size: 40, version: 1, flags: 0x4 | 0x20 | 0x1, kind: 0, color_bits: 32, rest: [0; 30] };
    /// El modo `compute` de melonDS pide OpenGL 4.3. El clásico, que pide menos, deja costuras negras en el suelo.
    const VERSION: (u32, u32) = (4, 3);
    /// WGL_CONTEXT_MAJOR_VERSION, MINOR_VERSION y PROFILE_MASK (perfil «core»), cada uno con su valor.
    const CONTEXT: [i32; 7] = [0x2091, VERSION.0 as i32, 0x2092, VERSION.1 as i32, 0x9126, 1, 0];
    /// retro_hw_context_type: sin contexto, y OpenGL moderno (perfil «core»).
    const NONE: i32 = 0;
    const OPENGL_CORE: i32 = 3;
    const TEXTURE_2D: u32 = 0x0de1;
    const RGBA8: i32 = 0x8058;
    const RGBA: u32 = 0x1908;
    const UNSIGNED_BYTE: u32 = 0x1401;
    const FRAMEBUFFER: u32 = 0x8d40;
    const READ: u32 = 0x8ca8;
    const DRAW: u32 = 0x8ca9;
    const COLOR0: u32 = 0x8ce0;
    const COMPLETE: u32 = 0x8cd5;
    const COLOR_BIT: u32 = 0x4000;
    const NEAREST: u32 = 0x2600;
    const SCISSOR_TEST: u32 = 0x0c11;
    const PACK_BUFFER: u32 = 0x88eb;
    /// Más que la imagen de cualquier consola a la resolución más alta que se ofrece.
    const PROBE: u32 = 2048;

    /// Donde dibuja el núcleo. Lo pregunta en cada fotograma, desde dentro.
    static DRAWN: AtomicU32 = AtomicU32::new(0);
    unsafe extern "C" fn framebuffer() -> usize { DRAWN.load(Ordering::Relaxed) as usize }
    /// Una función de OpenGL. Las de la versión 1.1 no las da wglGetProcAddress: están en la propia DLL.
    unsafe extern "C" fn proc(name: *const c_char) -> *const c_void {
        let found = wglGetProcAddress(name);
        // Si no la tiene da 0, o según el controlador 1, 2, 3 o -1.
        if matches!(found as isize, -1..=3) { GetProcAddress(GetModuleHandleA(c"opengl32.dll".as_ptr()), name) } else { found }
    }

    /// Las funciones de OpenGL posteriores a la 1.1.
    struct Functions {
        bind: unsafe extern "system" fn(u32, u32),
        blit: unsafe extern "system" fn(i32, i32, i32, i32, i32, i32, i32, i32, u32, u32),
        bind_buffer: unsafe extern "system" fn(u32, u32),
        attach: unsafe extern "system" fn(u32, u32, u32, u32, i32),
        status: unsafe extern "system" fn(u32) -> u32,
        gen_framebuffers: unsafe extern "system" fn(i32, *mut u32),
    }
    macro_rules! gl {
        ($name:literal) => {{
            let p = proc($name.as_ptr());
            if p.is_null() { return Err(format!("OpenGL no tiene {}", $name.to_string_lossy())) }
            transmute::<*const c_void, _>(p)
        }};
    }
    impl Functions {
        unsafe fn find() -> Result<Functions, String> {
            Ok(Functions {
                bind: gl!(c"glBindFramebuffer"),
                blit: gl!(c"glBlitFramebuffer"),
                bind_buffer: gl!(c"glBindBuffer"),
                attach: gl!(c"glFramebufferTexture2D"),
                status: gl!(c"glCheckFramebufferStatus"),
                gen_framebuffers: gl!(c"glGenFramebuffers"),
            })
        }
    }

    /// La ventana y su contexto. Aparte, para que se suelten también si algo falla al abrir.
    struct Window { window: Ptr, dc: Ptr, context: Ptr }
    impl Drop for Window {
        fn drop(&mut self) {
            unsafe {
                if !self.context.is_null() {
                    wglMakeCurrent(null_mut(), null_mut());
                    wglDeleteContext(self.context);
                }
                if !self.dc.is_null() { ReleaseDC(self.window, self.dc); }
                if !self.window.is_null() { DestroyWindow(self.window); }
            }
        }
    }
    impl Window {
        unsafe fn open() -> Result<Window, String> {
            let mut w = Window { window: null_mut(), dc: null_mut(), context: null_mut() };
            w.window = CreateWindowExA(0, c"STATIC".as_ptr(), c"ss-link".as_ptr(), WS_POPUP, 0, 0, 1, 1, HWND_MESSAGE, null_mut(), null_mut(), null_mut());
            if w.window.is_null() { return Err("No se pudo crear la ventana oculta".into()) }
            w.dc = GetDC(w.window);
            let format = ChoosePixelFormat(w.dc, &PIXELS);
            if format == 0 || SetPixelFormat(w.dc, format, &PIXELS) == 0 { return Err("Sin formato de píxel para OpenGL".into()) }
            // El contexto moderno se pide con una función que solo da otro contexto ya abierto.
            let old = wglCreateContext(w.dc);
            if old.is_null() { return Err("Sin OpenGL".into()) }
            let modern = w.modern(old);
            wglDeleteContext(old);
            modern.map(|()| w)
        }
        unsafe fn modern(&mut self, old: Ptr) -> Result<(), String> {
            if wglMakeCurrent(self.dc, old) == 0 { return Err("Sin OpenGL".into()) }
            let create: unsafe extern "system" fn(Ptr, Ptr, *const i32) -> Ptr = gl!(c"wglCreateContextAttribsARB");
            self.context = create(self.dc, null_mut(), CONTEXT.as_ptr());
            if self.context.is_null() || wglMakeCurrent(self.dc, self.context) == 0 { return Err(format!("Sin OpenGL {}.{}", VERSION.0, VERSION.1)) }
            Ok(())
        }
    }

    struct Target { fbo: u32, texture: u32 }
    type Call = Option<unsafe extern "C" fn()>;

    pub struct Gl {
        f: Functions,
        /// Donde dibuja el núcleo, y una copia con las filas del revés: OpenGL guarda la primera abajo.
        drawn: Target,
        flipped: Target,
        size: (u32, u32),
        /// Lo que hay que llamar del núcleo al empezar y al acabar. Con esto, ha aceptado y dibuja con OpenGL.
        core: Option<(Call, Call)>,
        _window: Window,
    }
    impl Gl {
        /// Un error si este equipo no puede dar un contexto de OpenGL 4.3.
        pub fn open() -> Result<Gl, String> {
            unsafe {
                let window = Window::open()?;
                let f = Functions::find()?;
                let target = || {
                    let mut t = Target { fbo: 0, texture: 0 };
                    glGenTextures(1, &mut t.texture);
                    (f.gen_framebuffers)(1, &mut t.fbo);
                    t
                };
                let (drawn, flipped) = (target(), target());
                let mut gl = Gl { f, drawn, flipped, size: (0, 0), core: None, _window: window };
                gl.resize(PROBE, PROBE)?; // si no puede con una imagen grande, que se sepa aquí: aún se puede ir por software
                DRAWN.store(gl.drawn.fbo, Ordering::Relaxed);
                Ok(gl)
            }
        }
        pub fn active(&self) -> bool { self.core.is_some() }
        /// SET_HW_RENDER: el núcleo dice cómo quiere el contexto, y se le contesta dónde dibujar. False: no se le puede dar.
        pub fn accept(&mut self, wanted: &mut HwRender) -> bool {
            self.core = None;
            if wanted.kind == NONE { return true }
            if wanted.kind != OPENGL_CORE || (wanted.major, wanted.minor) > VERSION { return false }
            wanted.framebuffer = Some(framebuffer);
            wanted.proc = Some(proc);
            self.core = Some((wanted.reset, wanted.destroy));
            true
        }
        /// Con el juego cargado y sabiendo lo que mide la imagen: el núcleo ya puede usar OpenGL.
        pub fn start(&mut self, width: u32, height: u32) -> Result<(), String> {
            let Some((reset, _)) = self.core else { return Ok(()) };
            self.resize(width, height)?;
            if let Some(reset) = reset { unsafe { reset() } }
            Ok(())
        }
        /// La imagen del último fotograma, en RGBA y con la primera fila arriba.
        pub fn read(&mut self, width: u32, height: u32, out: &mut Vec<u8>) -> Result<(), String> {
            self.resize(width, height)?;
            out.resize(width as usize * height as usize * 4, 0);
            let (f, w, h) = (&self.f, width as i32, height as i32);
            unsafe {
                glDisable(SCISSOR_TEST); // el núcleo puede dejarlo puesto, y recortaría la copia
                (f.bind_buffer)(PACK_BUFFER, 0);
                (f.bind)(READ, self.drawn.fbo);
                (f.bind)(DRAW, self.flipped.fbo);
                (f.blit)(0, 0, w, h, 0, h, w, 0, COLOR_BIT, NEAREST);
                (f.bind)(READ, self.flipped.fbo);
                glReadPixels(0, 0, w, h, RGBA, UNSIGNED_BYTE, out.as_mut_ptr());
                (f.bind)(FRAMEBUFFER, 0);
            }
            Ok(())
        }
        /// Antes de descargar el juego: el núcleo suelta lo suyo.
        pub fn stop(&mut self) {
            if let Some((_, Some(destroy))) = self.core.take() { unsafe { destroy() } }
        }
        fn resize(&mut self, width: u32, height: u32) -> Result<(), String> {
            if self.size == (width, height) { return Ok(()) }
            for t in [&self.drawn, &self.flipped] {
                let status = unsafe {
                    glBindTexture(TEXTURE_2D, t.texture);
                    glTexImage2D(TEXTURE_2D, 0, RGBA8, width as i32, height as i32, 0, RGBA, UNSIGNED_BYTE, null());
                    (self.f.bind)(FRAMEBUFFER, t.fbo);
                    (self.f.attach)(FRAMEBUFFER, COLOR0, TEXTURE_2D, t.texture, 0);
                    (self.f.status)(FRAMEBUFFER)
                };
                if status != COMPLETE { return Err(format!("OpenGL no puede con una imagen de {width}×{height} (0x{status:x})")) }
            }
            unsafe {
                glBindTexture(TEXTURE_2D, 0);
                (self.f.bind)(FRAMEBUFFER, 0);
            }
            self.size = (width, height);
            Ok(())
        }
    }
}
