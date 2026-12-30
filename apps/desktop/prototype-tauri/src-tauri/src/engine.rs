// PROTOTIPO (#544). El motor sin Node ni Bun: el emulador, el disco y los mensajes en Rust, y la lógica (EngineHost y los
// plugins, el mismo TypeScript de Electron) en QuickJS, en este mismo hilo. Así leer la memoria del juego es una llamada.
use crate::gl::Gl;
use crate::core::{core_zone, separate_threads, set_core_zone, Core, Input};
use rquickjs::{function::Func, ArrayBuffer, CatchResultExt, Context, Ctx, Exception, Function, Object, Result, Runtime, TypedArray};
use sha1::{Digest, Sha1};
use std::io::{Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

enum Event { Open(u32), Message(Vec<u8>), Stop }

/// Lo que usan las funciones de Rust que llama JavaScript. Todo en el hilo del motor.
struct Shared { core: Option<Core>, gl: Option<Gl>, out: Sender<(Vec<u8>, Vec<u8>)>, sha1: Sha1, start: Instant }
static mut SHARED: Option<Shared> = None;
fn shared() -> &'static mut Shared {
    unsafe { (*std::ptr::addr_of_mut!(SHARED)).as_mut().unwrap() }
}
fn core<'a>(ctx: &Ctx) -> Result<&'a mut Core> {
    shared().core.as_mut().ok_or_else(|| Exception::throw_message(ctx, "sin núcleo"))
}

type Bytes<'js> = TypedArray<'js, u8>;
fn raw<'a>(b: &'a Bytes) -> &'a [u8] { unsafe { b.as_bytes() }.unwrap_or(&[]) }
fn fail<T>(ctx: &Ctx, r: std::io::Result<T>) -> Result<T> { r.map_err(|e| Exception::throw_message(ctx, &e.to_string())) }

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
    n.set("coreZone", Func::from(|name: String| core_zone(&name)))?;
    n.set("setCoreZone", Func::from(|name: String, value: i32| set_core_zone(&name, value)))?;
    n.set("removeDir", Func::from(|ctx: Ctx<'js>, p: String| fail(&ctx, std::fs::remove_dir_all(p).or_else(|e| if e.kind() == std::io::ErrorKind::NotFound { Ok(()) } else { Err(e) }))))?;
    // Lo que sigue lo usan los programas de prueba (tools/rust), no la app.
    n.set("frame", Func::from(|ctx: Ctx<'js>| { let f = core(&ctx)?.take_frame(); ArrayBuffer::new(ctx, f) }))?;
    n.set("env", Func::from(|| std::env::vars_os().flat_map(|(k, v)| [k, v]).map(|s| s.to_string_lossy().into_owned()).collect::<Vec<_>>()))?;
    n.set("isDir", Func::from(|p: String| std::path::Path::new(&p).is_dir()))?;
    n.set("readDir", Func::from(read_dir))?;
    n.set("removeFile", Func::from(|ctx: Ctx<'js>, p: String| fail(&ctx, std::fs::remove_file(p))))?;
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

fn run(events: Receiver<Event>, mut config: serde_json::Value) {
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
        report("motor", ctx.eval::<(), _>(std::env::var("SS_JS").ok().and_then(|p| std::fs::read(p).ok()).unwrap_or(include_bytes!("../../dist-quickjs/engine.js").to_vec())).catch(&ctx).map_err(|e| e.to_string()));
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
        context.with(|ctx| {
            let g = |n: &str| ctx.globals().get::<_, Function>(n).unwrap();
            let r = match event {
                Event::Open(resolution) => {
                    config["resolution"] = resolution.into();
                    g("__open").call::<_, ()>((config.to_string(),))
                }
                Event::Message(b) => ArrayBuffer::new(ctx.clone(), b).and_then(|b| g("__message").call((b,))),
                Event::Stop => g("__stop").call(()),
            };
            report("mensaje", r.catch(&ctx).map_err(|e| e.to_string()));
        });
        jobs();
    }
}

fn send(mut to: TcpStream, out: Receiver<(Vec<u8>, Vec<u8>)>) {
    // Un mensaje de 393 KB le llega a WebView2 un refresco tarde una de cada cincuenta veces; uno pequeño, no.
    let raw = std::env::var_os("SS_RAW").is_some();
    for (a, mut b) in out {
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

pub struct Engine { pub hello: String, stop: Sender<Event>, thread: std::thread::JoinHandle<()> }
impl Engine {
    /// Guarda la partida y espera a que acabe.
    pub fn stop(self) {
        let _ = self.stop.send(Event::Stop);
        let _ = self.thread.join();
    }
}

pub fn start(rom: String, data: String, cores: String, worker: bool) -> Engine {
    if !data.is_empty() {
        for d in ["system", "saves"] {
            std::fs::create_dir_all(format!("{data}/{d}")).unwrap();
        }
    }
    let mut key = [0u8; 16];
    getrandom::fill(&mut key).unwrap();
    let token: String = key.iter().map(|b| format!("{b:02x}")).collect();
    let server = TcpListener::bind("127.0.0.1:0").unwrap();
    let hello = serde_json::json!({ "port": server.local_addr().unwrap().port(), "token": token, "worker": worker }).to_string();
    let (events, inbox) = channel();
    let (out, outbox) = channel();
    let config = serde_json::json!({ "rom": rom, "data": data, "cores": cores });
    let thread = std::thread::Builder::new().stack_size(16 << 20).spawn(move || {
        unsafe { SHARED = Some(Shared { core: None, gl: None, out, sha1: Sha1::new(), start: Instant::now() }) };
        run(inbox, config)
    }).unwrap();
    let tell = events.clone();
    std::thread::spawn(move || {
        let mut outbox = Some(outbox);
        for tcp in server.incoming().flatten() {
            let _ = tcp.set_nodelay(true);
            let writer = tcp.try_clone().unwrap();
            // Cualquier página web puede intentar abrir un WebSocket a 127.0.0.1: solo quien sepa la clave.
            let mut wanted = 1;
            #[allow(clippy::result_large_err)]
            let check = |req: &tungstenite::handshake::server::Request, res| if req.uri().path() == format!("/{token}") { wanted = resolution(req.uri().query()); Ok(res) } else {
                Err(tungstenite::http::Response::builder().status(401).body(None).unwrap())
            };
            let Ok(mut socket) = tungstenite::accept_hdr(tcp, check) else { continue };
            let Some(outbox) = outbox.take() else { return };
            std::thread::spawn(move || send(writer, outbox));
            let _ = tell.send(Event::Open(wanted));
            while let Ok(m) = socket.read() {
                if m.is_binary() {
                    let _ = tell.send(Event::Message(m.into_data().to_vec()));
                }
            }
            let _ = tell.send(Event::Stop);
            return;
        }
    });
    Engine { hello, stop: events, thread }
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
        let writer = std::thread::spawn(move || send(to, outbox));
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
