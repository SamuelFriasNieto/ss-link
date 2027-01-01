// PROTOTIPO (#544). El motor sin Node ni Bun: el emulador, el disco y los mensajes en Rust, y la lógica (EngineHost y los
// plugins, el mismo TypeScript de Electron) en QuickJS, en este mismo hilo. Así leer la memoria del juego es una llamada.
use crate::core::{separate_threads, Core, Input};
use crate::gl::Gl;
use rquickjs::{function::Func, ArrayBuffer, CatchResultExt, Context, Ctx, Exception, Function, Object, Result, Runtime, TypedArray};
use sha1::{Digest, Sha1};
use sha2::Sha256;
use std::io::{Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

enum Event {
    /// Se ha conectado la ventana (y la resolución que pide), le ha llegado algo de ella, o se ha ido.
    Open(u32), Message(Vec<u8>), Closed,
    /// Algo de quien lo ha arrancado (`Start::host`): un JSON, y bytes si los lleva.
    Host(String, Vec<u8>),
    Stop,
}
/// Por donde le habla quien lo ha arrancado.
#[derive(Clone)]
pub struct Inbox(Sender<Event>);
impl Inbox {
    pub fn tell(&self, json: String) { self.tell_with(json, vec![]) }
    pub fn tell_with(&self, json: String, bytes: Vec<u8>) { let _ = self.0.send(Event::Host(json, bytes)); }
    pub fn stop(&self) { let _ = self.0.send(Event::Stop); }
}

/// Lo que usan las funciones de Rust que llama JavaScript. Cada QuickJS tiene el suyo, en su hilo.
struct Shared { core: Option<Core>, gl: Option<Gl>, out: Sender<(Vec<u8>, Vec<u8>)>, sha1: Sha1, start: Instant, config: String, host: Host, hello: String, lock: Option<std::fs::File> }
thread_local!(static SHARED: std::cell::Cell<*mut Shared> = const { std::cell::Cell::new(std::ptr::null_mut()) });
fn shared() -> &'static mut Shared {
    unsafe { SHARED.get().as_mut() }.expect("fuera del hilo de QuickJS")
}
fn core<'a>(ctx: &Ctx) -> Result<&'a mut Core> {
    shared().core.as_mut().ok_or_else(|| Exception::throw_message(ctx, "sin núcleo"))
}

type Bytes<'js> = TypedArray<'js, u8>;
fn raw<'a>(b: &'a Bytes) -> &'a [u8] { unsafe { b.as_bytes() }.unwrap_or(&[]) }
/// Un error de disco, con el nombre que le da Node si es que no existe.
fn fail<T>(ctx: &Ctx, r: std::io::Result<T>) -> Result<T> {
    r.map_err(|e| Exception::throw_message(ctx, &if e.kind() == std::io::ErrorKind::NotFound { format!("ENOENT: {e}") } else { e.to_string() }))
}

fn read_at<'js>(ctx: Ctx<'js>, path: String, offset: f64, length: f64) -> Result<Bytes<'js>> {
    let read = || {
        let mut f = std::fs::File::open(path)?;
        f.seek(SeekFrom::Start(offset as u64))?;
        let mut out = Vec::with_capacity(length as usize);
        f.take(length as u64).read_to_end(&mut out)?;
        Ok(out)
    };
    TypedArray::new(ctx.clone(), fail(&ctx, read())?)
}
fn memory<'js>(ctx: Ctx<'js>, id: u32, offset: f64, length: f64) -> Result<Option<Bytes<'js>>> {
    let Some(all) = core(&ctx)?.memory(id) else { return Ok(None) };
    let wanted = if length < 0.0 { Some(all) } else { part(all, offset, length as usize) };
    wanted.map(|p| TypedArray::new_copy(ctx, p)).transpose()
}
fn write_memory<'js>(ctx: Ctx<'js>, id: u32, b: Bytes<'js>, offset: f64) -> Result<bool> {
    let (at, b) = (offset as usize, raw(&b));
    Ok(match core(&ctx)?.memory(id) {
        Some(all) if offset >= 0.0 && at < all.len() => {
            let n = b.len().min(all.len() - at);
            all[at..at + n].copy_from_slice(&b[..n]);
            true
        }
        _ => false,
    })
}
/// El trozo de `all` que se pide, si cabe entero.
fn part(all: &mut [u8], offset: f64, length: usize) -> Option<&mut [u8]> {
    // Un negativo o un NaN pasarían a ser 0.
    let from = if offset >= 0.0 { offset as usize } else { return None };
    all.get_mut(from..from.checked_add(length)?)
}
fn read_zone<'js>(ctx: Ctx<'js>, index: usize, offset: f64, length: usize) -> Result<Option<Bytes<'js>>> {
    core(&ctx)?.zone(index).and_then(|z| part(z, offset, length)).map(|p| TypedArray::new_copy(ctx, p)).transpose()
}
fn write_zone<'js>(ctx: Ctx<'js>, index: usize, offset: f64, b: Bytes<'js>) -> Result<bool> {
    let b = raw(&b);
    Ok(core(&ctx)?.zone(index).and_then(|z| part(z, offset, b.len())).map(|p| p.copy_from_slice(b)).is_some())
}
fn load<'js>(ctx: Ctx<'js>, path: String, rom: Option<Bytes<'js>>) -> Result<Option<Vec<f64>>> {
    let av = core(&ctx)?.load(&path, rom.map(|r| raw(&r).to_vec())).map_err(|e| Exception::throw_message(&ctx, &e))?;
    Ok(av.map(|a| a.to_vec()))
}
fn open<'js>(ctx: Ctx<'js>, dll: String, system: String, save: String, options: Vec<String>) -> Result<String> {
    let c = Core::open(&dll, &system, &save, options, shared().gl.take()).map_err(|e| Exception::throw_message(&ctx, &e))?;
    let info = serde_json::json!({ "name": c.name, "version": c.version, "needFullpath": c.need_fullpath }).to_string();
    shared().core = Some(c);
    Ok(info)
}
fn audio<'js>(ctx: Ctx<'js>) -> Result<Option<TypedArray<'js, i16>>> {
    let a = core(&ctx)?.take_audio();
    if a.is_empty() { Ok(None) } else { TypedArray::new(ctx, a).map(Some) }
}
fn serialize<'js>(ctx: Ctx<'js>) -> Result<Option<Bytes<'js>>> {
    core(&ctx)?.serialize().map(|s| TypedArray::new(ctx, s)).transpose()
}
/// La imagen va del núcleo a la ventana sin pasar por JavaScript.
fn post_frame(ctx: Ctx, json: String) -> Result<()> {
    let mut head = (json.len() as u32).to_le_bytes().to_vec();
    head.extend(json.as_bytes());
    let _ = shared().out.send((head, core(&ctx)?.take_frame()));
    Ok(())
}

/// Se queda con un archivo mientras viva este proceso, y deja al lado cómo hablarle. False si ya lo tiene otro, al que avisa.
fn lock(path: String) -> bool {
    let Ok(file) = std::fs::File::options().create(true).truncate(false).write(true).open(&path) else { return false };
    let address = format!("{path}.json");
    if file.try_lock().is_ok() {
        shared().lock = Some(file);
        let _ = std::fs::write(address, &shared().hello);
        return true;
    }
    let other = std::fs::read(address).ok().and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok());
    if let Some(other) = other {
        let _ = tungstenite::connect(format!("ws://127.0.0.1:{}/{}{OTHER}", other["port"], other["token"].as_str().unwrap_or("")));
    }
    false
}
/// Lo que se añade a la clave para decir solo que se ha intentado abrir otra copia.
const OTHER: &str = "-otra";

/// Un programa hasta que acaba: su código de salida y lo que ha escrito.
fn command<'js>(ctx: Ctx<'js>, program: String, args: Vec<String>) -> Result<Object<'js>> {
    let done = fail(&ctx, std::process::Command::new(program).args(args).stdin(std::process::Stdio::null()).output())?;
    let o = Object::new(ctx)?;
    o.set("status", done.status.code())?;
    o.set("stdout", String::from_utf8_lossy(&done.stdout).into_owned())?;
    o.set("stderr", String::from_utf8_lossy(&done.stderr).into_owned())?;
    Ok(o)
}
/// Los nombres de lo que hay en una carpeta.
fn read_dir(ctx: Ctx, path: String) -> Result<Vec<String>> {
    let names = || std::fs::read_dir(path)?.map(|f| Ok(f?.file_name().to_string_lossy().into_owned())).collect();
    fail(&ctx, names())
}

fn install<'js>(ctx: &Ctx<'js>) -> Result<()> {
    let n = Object::new(ctx.clone())?;
    n.set("log", Func::from(|s: String| eprintln!("{s}")))?;
    n.set("now", Func::from(|| shared().start.elapsed().as_secs_f64() * 1000.0))?;
    n.set("origin", Func::from(|| (SystemTime::now().duration_since(UNIX_EPOCH).unwrap() - shared().start.elapsed()).as_secs_f64() * 1000.0))?;
    n.set("utf8", Func::from(|ctx: Ctx<'js>, s: String| TypedArray::<u8>::new(ctx, s.into_bytes())))?;
    n.set("text", Func::from(|b: Bytes<'js>| String::from_utf8_lossy(raw(&b)).into_owned()))?;
    n.set("random", Func::from(|ctx: Ctx<'js>, n: usize| { let mut b = vec![0u8; n]; getrandom::fill(&mut b).unwrap(); TypedArray::<u8>::new(ctx, b) }))?;
    n.set("crc32", Func::from(|b: Bytes<'js>| crc32fast::hash(raw(&b)) as f64))?;
    n.set("sha1Start", Func::from(|| shared().sha1 = Sha1::new()))?;
    n.set("sha1Update", Func::from(|b: Bytes<'js>| shared().sha1.update(raw(&b))))?;
    n.set("sha1End", Func::from(|| shared().sha1.finalize_reset().iter().map(|b| format!("{b:02x}")).collect::<String>()))?;
    n.set("sha256", Func::from(|b: Bytes<'js>| Sha256::digest(raw(&b)).iter().map(|b| format!("{b:02x}")).collect::<String>()))?;
    n.set("url", Func::from(|s: String| url::Url::parse(&s).ok().map(|u| vec![format!("{}://{}{}", u.scheme(), u.host_str().unwrap_or(""), u.port().map_or(String::new(), |p| format!(":{p}"))), u.path().to_owned()])))?;
    n.set("config", shared().config.as_str())?;
    n.set("host", Func::from(|json: String| (shared().host)(json)))?;
    n.set("lock", Func::from(lock))?;
    n.set("removeFile", Func::from(|ctx: Ctx<'js>, p: String| fail(&ctx, std::fs::remove_file(p))))?;
    n.set("size", Func::from(|p: String| std::fs::metadata(p).ok().map(|m| m.len() as f64)))?;
    n.set("modified", Func::from(|p: String| std::fs::metadata(p).and_then(|m| m.modified()).map(|t| t.duration_since(UNIX_EPOCH).unwrap().as_secs_f64() * 1000.0).unwrap_or(0.0)))?;
    n.set("readAt", Func::from(read_at))?;
    n.set("write", Func::from(|ctx: Ctx<'js>, p: String, b: Bytes<'js>| fail(&ctx, std::fs::write(p, raw(&b)))))?;
    n.set("rename", Func::from(|ctx: Ctx<'js>, a: String, b: String| fail(&ctx, std::fs::rename(a, b))))?;
    n.set("mkdir", Func::from(|ctx: Ctx<'js>, p: String| fail(&ctx, std::fs::create_dir_all(p))))?;
    n.set("post", Func::from(|b: Bytes<'js>| { let _ = shared().out.send((raw(&b).to_vec(), vec![])); }))?;
    n.set("postFrame", Func::from(post_frame))?;
    n.set("separateThreads", Func::from(separate_threads))?;
    n.set("openGl", Func::from(|ctx: Ctx<'js>| Gl::open().map(|gl| shared().gl = Some(gl)).map_err(|e| Exception::throw_message(&ctx, &e))))?;
    n.set("usesGl", Func::from(|| shared().core.as_ref().is_some_and(Core::uses_gl)))?;
    n.set("open", Func::from(open))?;
    n.set("load", Func::from(load))?;
    n.set("message", Func::from(|ctx: Ctx<'js>| core(&ctx).map(|c| c.message())))?;
    n.set("input", Func::from(|ctx: Ctx<'js>, buttons: u32, x: i32, y: i32, p: i32, sx: i32, sy: i32| core(&ctx).map(|c| c.input(Input { buttons, x: x as i16, y: y as i16, pressed: p as i16, sx: sx as i16, sy: sy as i16 }))))?;
    n.set("run", Func::from(|ctx: Ctx<'js>, draw: bool| core(&ctx)?.run(draw).map(|size| size.map(|(w, h)| vec![w, h])).map_err(|e| Exception::throw_message(&ctx, &e))))?;
    n.set("audio", Func::from(audio))?;
    n.set("memory", Func::from(memory))?;
    n.set("writeMemory", Func::from(write_memory))?;
    n.set("zones", Func::from(|ctx: Ctx<'js>| core(&ctx).map(|c| c.zones().into_iter().map(|n| n as f64).collect::<Vec<_>>())))?;
    n.set("readZone", Func::from(read_zone))?;
    n.set("writeZone", Func::from(write_zone))?;
    n.set("serialize", Func::from(serialize))?;
    n.set("unserialize", Func::from(|ctx: Ctx<'js>, b: Bytes<'js>| core(&ctx).map(|c| c.unserialize(raw(&b)))))?;
    n.set("gameRead", Func::from(|ctx: Ctx<'js>, address: f64, length: u32| core(&ctx)?.game_read(address as u32, length).map(|b| TypedArray::<u8>::new(ctx, b)).transpose()))?;
    n.set("gameWrite", Func::from(|ctx: Ctx<'js>, address: f64, b: Bytes<'js>| core(&ctx).map(|c| c.game_write(address as u32, raw(&b)))))?;
    n.set("gameRegions", Func::from(|ctx: Ctx<'js>, max: u32| core(&ctx).map(|c| c.game_regions(max).into_iter().map(f64::from).collect::<Vec<_>>())))?;
    n.set("setClock", Func::from(|ctx: Ctx<'js>, ms: f64| core(&ctx).map(|c| c.set_clock(ms as u64))))?;
    n.set("setSoundSlowdown", Func::from(|ctx: Ctx<'js>, times: f64| core(&ctx).map(|c| c.set_sound_slowdown(times))))?;
    n.set("setZone", Func::from(|ctx: Ctx<'js>, west: Option<i32>| core(&ctx).map(|c| c.set_zone(west))))?;
    n.set("removeDir", Func::from(|ctx: Ctx<'js>, p: String| fail(&ctx, std::fs::remove_dir_all(p).or_else(|e| if e.kind() == std::io::ErrorKind::NotFound { Ok(()) } else { Err(e) }))))?;
    n.set("setModified", Func::from(|ctx: Ctx<'js>, p: String, ms: f64| fail(&ctx, std::fs::File::options().write(true).open(p).and_then(|f| f.set_modified(UNIX_EPOCH + Duration::from_secs_f64(ms / 1000.0))))))?;
    n.set("isDir", Func::from(|p: String| std::path::Path::new(&p).is_dir()))?;
    n.set("readDir", Func::from(read_dir))?;
    n.set("cwd", Func::from(|| std::env::current_dir().unwrap_or_default().to_string_lossy().into_owned()))?;
    n.set("tmp", Func::from(|| std::env::temp_dir().to_string_lossy().into_owned()))?;
    // Lo que sigue lo usan los programas de prueba (tools/rust), no la app.
    n.set("frame", Func::from(|ctx: Ctx<'js>| { let f = core(&ctx)?.take_frame(); ArrayBuffer::new(ctx, f) }))?;
    n.set("env", Func::from(|| std::env::vars_os().flat_map(|(k, v)| [k, v]).map(|s| s.to_string_lossy().into_owned()).collect::<Vec<_>>()))?;
    n.set("command", Func::from(command))?;
    // Un programa no sigue después de su `process.exit`. El plazo es para que salga lo último que ha mandado.
    n.set("halt", Func::from(|ms: u32| -> () { std::thread::sleep(Duration::from_millis(ms.into())); std::process::exit(0) }))?;
    n.set("probe", std::env::var_os("SS_PROBE").is_some())?;
    n.set("unload", Func::from(|ctx: Ctx<'js>| core(&ctx).map(|c| c.unload())))?;
    ctx.globals().set("native", n)
}

/// La resolución que pide la ventana en la dirección (`?resolution=2`). Las que hay son las de `RESOLUTIONS` (protocol.ts).
fn resolution(query: Option<&str>) -> u32 {
    let asked = query.and_then(|q| q.split('&').find_map(|p| p.strip_prefix("resolution="))).and_then(|n| n.parse().ok());
    asked.filter(|n| (1..=3).contains(n)).unwrap_or(1)
}

fn run(events: Receiver<Event>, script: Vec<u8>) {
    let rt = Runtime::new().unwrap();
    rt.set_max_stack_size(4 << 20);
    // Un programa de prueba tiene que acabar mal si una promesa suya falla y nadie la mira.
    rt.set_host_promise_rejection_tracker(Some(Box::new(|ctx, promise, reason, handled| {
        if let Ok(f) = ctx.globals().get::<_, Function>("__rejected") { let _ = f.call::<_, ()>((promise, reason, handled)); }
    })));
    let context = Context::full(&rt).unwrap();
    let jobs = || context.with(|ctx| while ctx.drain_jobs().is_err() { eprintln!("una promesa ha fallado") });
    let report = |what: &str, r: std::result::Result<(), String>| if let Err(e) = r { eprintln!("{what}: {e}") };
    context.with(|ctx| {
        install(&ctx).unwrap();
        report("motor", ctx.eval::<(), _>(script).catch(&ctx).map_err(|e| e.to_string()));
    });
    jobs();
    loop {
        let (wait, done) = context.with(|ctx| {
            let f: Function = ctx.globals().get("__timers").unwrap();
            let wait = f.call::<_, f64>(()).catch(&ctx).map_err(|e| eprintln!("temporizador: {e}")).unwrap_or(1.0);
            (wait, ctx.globals().get::<_, Function>("__done").unwrap().call::<_, bool>(()).unwrap())
        });
        if rt.is_job_pending() {
            jobs();
            continue;
        }
        if done {
            return;
        }
        let event = match events.recv_timeout(Duration::from_secs_f64(wait / 1000.0)) {
            Ok(e) => e,
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => Event::Stop,
        };
        let from = Instant::now();
        context.with(|ctx| {
            let g = |n: &str| ctx.globals().get::<_, Function>(n).unwrap();
            let r = match event {
                Event::Open(resolution) => g("__open").call::<_, ()>((resolution,)),
                Event::Message(b) => ArrayBuffer::new(ctx.clone(), b).and_then(|b| g("__message").call((b,))),
                Event::Closed => g("__closed").call(()),
                Event::Host(json, bytes) => TypedArray::<u8>::new(ctx.clone(), bytes).and_then(|b| g("__host").call((json, b))),
                Event::Stop => g("__stop").call(()),
            };
            report("mensaje", r.catch(&ctx).map_err(|e| e.to_string()));
        });
        jobs();
        if let Some(core) = shared().core.as_mut() { core.worked(from.elapsed()) }
    }
}

/// La cola hacia la ventana, y lo que ya se había sacado de ella cuando se fue la anterior.
struct Outbox { queue: Receiver<(Vec<u8>, Vec<u8>)>, kept: Option<(Vec<u8>, Vec<u8>)> }
/// Lo que sale hacia la ventana. Lo que quede al irse ella es para la siguiente.
fn send(mut to: TcpStream, out: &Mutex<Outbox>, gone: &AtomicBool) {
    crate::pace::mine(); // por aquí sale cada imagen
    let mut out = out.lock().unwrap();
    // Un mensaje de 393 KB le llega a WebView2 un refresco tarde una de cada cincuenta veces; uno pequeño, no.
    let raw = std::env::var_os("SS_RAW").is_some();
    while !gone.load(Relaxed) {
        let next = match out.kept.take() {
            Some(m) => Ok(m),
            None => out.queue.recv_timeout(Duration::from_millis(200)),
        };
        let (a, mut b) = match next {
            Ok(m) if gone.load(Relaxed) => return out.kept = Some(m), // ya es para la siguiente
            Ok(m) => m,
            Err(RecvTimeoutError::Timeout) => continue,
            // Ha acabado. Si su proceso sigue (shell::inside), nadie más le cierra la puerta a la ventana. Se despide (1000):
            // un corte no dice nada, y la ventana vuelve a llamar (link.ts).
            Err(RecvTimeoutError::Disconnected) => {
                let _ = to.write_all(&[0x88, 2, 0x03, 0xE8]);
                let _ = to.shutdown(std::net::Shutdown::Both);
                return;
            }
        };
        if !raw && b.len() > 100_000 {
            let small = lz4_flex::block::compress(&b);
            if small.len() < b.len() { b = small }
        }
        let n = a.len() + b.len();
        let mut m = vec![0x82u8];
        match n {
            0..=125 => m.push(n as u8),
            126..=65535 => { m.push(126); m.extend((n as u16).to_be_bytes()) }
            _ => { m.push(127); m.extend((n as u64).to_be_bytes()) }
        }
        m.extend(a);
        if to.write_all(&m).and_then(|_| to.write_all(&b)).is_err() {
            return;
        }
    }
}

type Host = Box<dyn Fn(String) + Send>;
/// Qué corre en un QuickJS nuevo, y con quién habla.
pub struct Start {
    pub script: Vec<u8>,
    /// Lo que JavaScript lee en `native.config`.
    pub config: String,
    /// Lo que JavaScript le dice a quien lo ha arrancado, con `native.host`.
    pub host: Host,
    /// Si se va la ventana, sigue, y puede volver: se ha recargado, o Android le ha cortado la conexión. Sin esto, es de una sola.
    pub keep: bool,
    pub worker: bool,
}

pub struct Engine { pub hello: String, pub inbox: Inbox, thread: std::thread::JoinHandle<()> }
impl Engine {
    #[allow(dead_code)] // solo lo mira main.rs
    pub fn ended(&self) -> bool { self.thread.is_finished() }
    /// Guarda la partida y espera a que acabe.
    pub fn stop(self) {
        self.inbox.stop();
        self.join();
    }
    pub fn join(self) { let _ = self.thread.join(); }
}

/// Con SS_JS, el de ese archivo: para probar o medir un cambio sin volver a compilar.
pub fn engine_script() -> Vec<u8> {
    std::env::var("SS_JS").ok().and_then(|p| std::fs::read(p).ok()).unwrap_or_else(|| include_bytes!("../../dist-quickjs/engine.js").to_vec())
}

/// El motor de un solo juego, sin quien lo mande: el de los tests y el que se mide.
pub fn start(rom: String, data: String, cores: String, worker: bool) -> Engine {
    if !data.is_empty() {
        for d in ["system", "saves"] {
            std::fs::create_dir_all(format!("{data}/{d}")).unwrap();
        }
    }
    let script = engine_script();
    let config = serde_json::json!({ "rom": rom, "data": data, "cores": cores }).to_string();
    launch(Start { script, config, host: Box::new(|_| ()), keep: false, worker })
}

pub fn launch(what: Start) -> Engine {
    let mut key = [0u8; 16];
    getrandom::fill(&mut key).unwrap();
    let token: String = key.iter().map(|b| format!("{b:02x}")).collect();
    let server = TcpListener::bind("127.0.0.1:0").unwrap();
    let hello = serde_json::json!({ "port": server.local_addr().unwrap().port(), "token": token, "worker": what.worker }).to_string();
    let (events, inbox) = channel();
    let (out, outbox) = channel();
    let outbox = Arc::new(Mutex::new(Outbox { queue: outbox, kept: None }));
    let Start { script, config, host, keep, .. } = what;
    let address = hello.clone();
    let thread = std::thread::Builder::new().stack_size(16 << 20).spawn(move || {
        let mine = Box::into_raw(Box::new(Shared { core: None, gl: None, out, sha1: Sha1::new(), start: Instant::now(), config, host, hello: address, lock: None }));
        SHARED.set(mine);
        run(inbox, script);
        SHARED.set(std::ptr::null_mut());
        drop(unsafe { Box::from_raw(mine) });
    }).unwrap();
    let tell = events.clone();
    let taken = Arc::new(AtomicBool::new(false));
    // Cada una en su hilo: con la ventana puesta, también puede llamar otra copia de la app (`lock`).
    std::thread::spawn(move || for tcp in server.incoming().flatten() {
        let (tell, token, outbox, taken) = (tell.clone(), token.clone(), outbox.clone(), taken.clone());
        std::thread::spawn(move || attend(tcp, &token, &tell, &outbox, || keep || !taken.swap(true, Relaxed)));
    });
    Engine { hello, inbox: Inbox(events), thread }
}

/// Una conexión, hasta que se va. La ventana es una: si aún está la anterior, espera a que se vaya. `may`: si se admite otra.
fn attend(tcp: TcpStream, token: &str, tell: &Sender<Event>, outbox: &Mutex<Outbox>, may: impl Fn() -> bool) {
    let _ = tcp.set_nodelay(true);
    let Ok(writer) = tcp.try_clone() else { return };
    // Cualquier página web puede intentar abrir un WebSocket a 127.0.0.1: solo quien sepa la clave.
    let mut wanted = 1;
    #[allow(clippy::result_large_err)]
    let check = |req: &tungstenite::handshake::server::Request, res| if req.uri().path() == format!("/{token}") { wanted = resolution(req.uri().query()); Ok(res) } else {
        if req.uri().path() == format!("/{token}{OTHER}") { let _ = tell.send(Event::Host(r#"{"t":"second-instance"}"#.into(), vec![])); }
        Err(tungstenite::http::Response::builder().status(401).body(None).unwrap())
    };
    let Ok(mut socket) = tungstenite::accept_hdr(tcp, check) else { return };
    if !may() { return }
    let gone = AtomicBool::new(false);
    std::thread::scope(|threads| {
        threads.spawn(|| send(writer, outbox, &gone));
        let _ = tell.send(Event::Open(wanted));
        while let Ok(m) = socket.read() {
            if m.is_binary() {
                let _ = tell.send(Event::Message(m.into_data().to_vec()));
            }
        }
        gone.store(true, Relaxed);
    });
    let _ = tell.send(Event::Closed);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn un_trozo_que_no_cabe_entero_no_se_da() {
        let mut all = [1u8, 2, 3, 4];
        assert_eq!(part(&mut all, 1.0, 2).as_deref(), Some(&[2u8, 3][..]));
        assert_eq!(part(&mut all, 0.0, 4).map(|p| p.len()), Some(4));
        assert!(part(&mut all, 3.0, 2).is_none());
        assert!(part(&mut all, 9.0, 0).is_none());
        assert!(part(&mut all, 1.0, usize::MAX).is_none());
        assert!(part(&mut all, -1.0, 2).is_none());
        assert!(part(&mut all, f64::NAN, 2).is_none());
    }

    /// Lo que sale de `send`, leído como lo lee un navegador.
    fn sent(parts: Vec<(Vec<u8>, Vec<u8>)>) -> Vec<Vec<u8>> {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let to = TcpStream::connect(server.local_addr().unwrap()).unwrap();
        let (tcp, _) = server.accept().unwrap();
        let n = parts.len();
        let (out, outbox) = channel();
        parts.into_iter().for_each(|p| out.send(p).unwrap());
        drop(out);
        let writer = std::thread::spawn(move || send(to, &Mutex::new(Outbox { queue: outbox, kept: None }), &AtomicBool::new(false)));
        let mut socket = tungstenite::WebSocket::from_raw_socket(tcp, tungstenite::protocol::Role::Client, None);
        let got = (0..n).map(|_| socket.read().unwrap().into_data().to_vec()).collect();
        writer.join().unwrap();
        got
    }

    #[test]
    fn los_mensajes_salen_enteros_midan_lo_que_midan() {
        // los largos en los que cambia la cabecera de WebSocket
        let parts: Vec<_> = [0, 125, 126, 65535, 65536].map(|n: usize| (vec![7u8; n / 2], vec![9u8; n - n / 2])).into();
        let whole: Vec<Vec<u8>> = parts.iter().map(|(a, b)| [a.clone(), b.clone()].concat()).collect();
        assert!(sent(parts) == whole);
    }

    /// Así la ventana sabe que no es un corte y no vuelve a llamar (link.ts).
    #[test]
    fn al_acabar_se_despide() {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let to = TcpStream::connect(server.local_addr().unwrap()).unwrap();
        let (tcp, _) = server.accept().unwrap();
        let (out, outbox) = channel();
        drop(out);
        send(to, &Mutex::new(Outbox { queue: outbox, kept: None }), &AtomicBool::new(false));
        let mut socket = tungstenite::WebSocket::from_raw_socket(tcp, tungstenite::protocol::Role::Client, None);
        let Ok(tungstenite::Message::Close(Some(said))) = socket.read() else { panic!("no se ha despedido") };
        assert_eq!(u16::from(said.code), 1000);
    }

    #[test]
    fn una_imagen_grande_va_comprimida_y_la_que_no_se_deja_va_tal_cual() {
        let flat = vec![5u8; 200_000];
        let mut x = 1u32;
        let noise: Vec<u8> = (0..200_000).map(|_| { x ^= x << 13; x ^= x >> 17; x ^= x << 5; x as u8 }).collect();
        let got = sent(vec![(vec![1, 2], flat.clone()), (vec![3], noise.clone())]);
        assert!(got[0].len() < 2_000 && got[0][..2] == [1, 2]);
        assert!(lz4_flex::block::decompress(&got[0][2..], flat.len()).unwrap() == flat);
        assert!(got[1][0] == 3 && got[1][1..] == noise);
    }
}
