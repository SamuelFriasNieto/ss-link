// Lo que el proceso principal (src/main/main.ts, en QuickJS: quickjs/main.ts) pide al sistema: un proceso para cada juego,
// descargar y abrir el navegador. La ventana la pone quien lo arranca: main.rs, lib.rs o, sin ventana, motor.rs.
use crate::engine::{engine_script, launch, Engine, Inbox, Start};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Lines, Write};
use std::net::{TcpListener, TcpStream};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

/// Un motor tiene este tiempo para arrancar y, cuando ya se le ha dicho que pare, para guardar y salir.
pub const PATIENCE: Duration = Duration::from_secs(10);
/// Se le pasa al proceso del motor: el puerto y la clave de quien lo ha abierto.
const PARENT: &str = "SS_PARENT";

/// Arranca el proceso principal. `window` hace lo que es de la ventana: recibe qué y el mensaje entero.
pub fn start(config: Value, window: impl Fn(&str, &Value, &Inbox) + Send + 'static) -> Engine {
    let me: Arc<OnceLock<Inbox>> = Arc::default();
    let mine = me.clone();
    let games: Mutex<HashMap<u64, Sender<String>>> = Mutex::default();
    let host = move |text: String| {
        let me = mine.wait();
        let Ok(m) = serde_json::from_str::<Value>(&text) else { return };
        let id = m["id"].as_u64().unwrap_or(0);
        match m["do"].as_str().unwrap_or("") {
            "fork" => { games.lock().unwrap().insert(id, fork(id, me.clone())); }
            "tell" => if let Some(game) = games.lock().unwrap().get(&id) { let _ = game.send(m["m"].to_string()); },
            // Sin nadie al otro lado, el motor guarda y sale. Si no sale a tiempo, su proceso se mata (`leaves`).
            "kill" => { games.lock().unwrap().remove(&id); }
            "fetch" => fetch(m, me.clone()),
            "open" if cfg!(not(target_os = "android")) => open(m["url"].as_str().unwrap_or("")),
            what => window(what, &m, me),
        }
    };
    let script = include_bytes!("../../dist-quickjs/main.js").to_vec();
    let engine = launch(Start { script, config: config.to_string(), host: Box::new(host), keep: true, worker: false });
    let _ = me.set(engine.inbox.clone());
    engine
}

/// Los motores que hay dentro de este proceso.
static HERE: AtomicUsize = AtomicUsize::new(0);
struct Here;
impl Here {
    fn new() -> Here { HERE.fetch_add(1, SeqCst); Here }
}
impl Drop for Here {
    fn drop(&mut self) { HERE.fetch_sub(1, SeqCst); }
}
/// Antes de acabar este proceso: espera a que los motores que lleva dentro guarden. False si alguno no ha acabado a tiempo.
#[allow(dead_code)] // main.rs no lleva ninguno dentro
pub fn saved(limit: Duration) -> bool {
    let from = Instant::now();
    while HERE.load(SeqCst) > 0 {
        if from.elapsed() > limit { return false }
        std::thread::sleep(Duration::from_millis(5));
    }
    true
}
/// Espera a que un motor salga. Pasado `limit` lo mata: colgado, se quedaría para siempre.
fn leaves(child: &Mutex<Child>, limit: Duration) -> std::io::Result<i32> {
    let from = Instant::now();
    loop {
        let mut child = child.lock().unwrap();
        if let Some(status) = child.try_wait()? { return Ok(status.code().unwrap_or(-1)) }
        if from.elapsed() > limit { child.kill()? }
        drop(child);
        std::thread::sleep(Duration::from_millis(5));
    }
}

/// Un motor nuevo. Lo que se mande por el canal le llega cuando esté listo; al soltarlo, el motor guarda y acaba.
fn fork(id: u64, me: Inbox) -> Sender<String> {
    let (to, orders) = channel();
    // En Android ya hay un proceso por juego: el de la ventana.
    let here = (cfg!(target_os = "android") || std::env::var("SS_ENGINE").as_deref() == Ok("here")).then(Here::new);
    std::thread::spawn(move || {
        let code = if here.is_some() { inside(id, &me, orders) } else { apart(id, &me, orders).unwrap_or_else(|e| { eprintln!("el proceso del motor: {e}"); 1 }) };
        drop(here);
        me.tell(json!({ "t": "exit", "id": id, "code": code }).to_string());
    });
    to
}

fn inside(id: u64, me: &Inbox, orders: Receiver<String>) -> i32 {
    let tell = me.clone();
    let host = move |m: String| tell.tell(format!(r#"{{"t":"child","id":{id},"m":{m}}}"#));
    let engine = launch(Start { script: engine_script(), config: "{}".into(), host: Box::new(host), keep: false, worker: true });
    me.tell(format!(r#"{{"t":"hello","id":{id},"hello":{}}}"#, engine.hello));
    let inbox = engine.inbox.clone();
    std::thread::spawn(move || {
        for order in orders { inbox.tell(order) }
        inbox.stop();
    });
    engine.join();
    0
}

/// Lo primero que dice un motor: la clave, que si no es la suya no es él, y su puerto. Para eso tiene `limit`; después puede callar.
fn meet(socket: TcpStream, key: &str, limit: Duration) -> std::io::Result<Option<(String, Lines<BufReader<TcpStream>>)>> {
    socket.set_read_timeout(Some(limit))?;
    let mut reader = BufReader::new(socket);
    let (mut said, mut hello) = (String::new(), String::new());
    if reader.read_line(&mut said).is_err() || said.trim_end() != key { return Ok(None) }
    if reader.read_line(&mut hello)? == 0 { return Err(std::io::Error::other("no ha dicho su puerto")) }
    reader.get_ref().set_read_timeout(None)?; // en el mismo del que se lee: en Windows, quitarlo en una copia no lo quita aquí
    Ok(Some((hello.trim_end().into(), reader.lines())))
}

fn apart(id: u64, me: &Inbox, orders: Receiver<String>) -> std::io::Result<i32> {
    let door = TcpListener::bind("127.0.0.1:0")?;
    let mut key = [0u8; 16];
    getrandom::fill(&mut key).unwrap();
    let key: String = key.iter().map(|b| format!("{b:02x}")).collect();
    let mut command = Command::new(std::env::current_exe()?);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000); // sin consola
    let mut child = command.arg("--engine").env(PARENT, format!("{}:{key}", door.local_addr()?.port())).stdin(Stdio::null()).stdout(Stdio::null()).spawn()?;
    let asked = Instant::now();
    door.set_nonblocking(true)?;
    let ((hello, lines), mut to) = loop {
        if let Ok((socket, _)) = door.accept() {
            socket.set_nonblocking(false)?;
            socket.set_nodelay(true)?;
            let to = socket.try_clone()?;
            if let Some(met) = meet(socket, &key, PATIENCE)? { break (met, to) }
        }
        if let Some(status) = child.try_wait()? { return Ok(status.code().unwrap_or(-1)) }
        if asked.elapsed() > PATIENCE {
            let _ = child.kill();
            return Err(std::io::Error::other("no ha arrancado"));
        }
        std::thread::sleep(Duration::from_millis(5));
    };
    me.tell(format!(r#"{{"t":"hello","id":{id},"hello":{hello}}}"#));
    let child = Arc::new(Mutex::new(child));
    let told = child.clone();
    std::thread::spawn(move || {
        for order in orders { if writeln!(to, "{order}").is_err() { return } }
        let _ = to.shutdown(std::net::Shutdown::Write);
        let _ = leaves(&told, PATIENCE);
    });
    for m in lines.map_while(Result::ok) { me.tell(format!(r#"{{"t":"child","id":{id},"m":{m}}}"#)) }
    // Ha cerrado: o ha acabado o se ha caído.
    leaves(&child, PATIENCE)
}

/// El proceso de un motor (--engine): hace lo que diga quien lo ha abierto y, si se va, guarda y sale. False si nadie lo ha abierto.
pub fn serve() -> bool {
    let Ok(parent) = std::env::var(PARENT) else { return false };
    let (port, key) = parent.split_once(':').expect("SS_PARENT");
    let socket = TcpStream::connect(("127.0.0.1", port.parse().expect("SS_PARENT"))).expect("ya no está quien ha abierto el motor");
    let _ = socket.set_nodelay(true);
    let out = Arc::new(Mutex::new(socket.try_clone().unwrap()));
    let say = move |line: &str| { let _ = writeln!(out.lock().unwrap(), "{line}"); };
    say(key);
    let tell = say.clone();
    let engine = launch(Start { script: engine_script(), config: "{}".into(), host: Box::new(move |m| tell(&m)), keep: false, worker: true });
    say(&engine.hello);
    let inbox = engine.inbox.clone();
    std::thread::spawn(move || {
        for order in BufReader::new(socket).lines().map_while(Result::ok) { inbox.tell(order) }
        inbox.stop();
        // Si se ha colgado y quien lo abrió ya se ha ido, nadie más lo va a parar.
        std::thread::sleep(PATIENCE);
        std::process::exit(1);
    });
    engine.join();
    true
}

/// Solo páginas: ni archivos ni programas.
fn open(url: &str) {
    if !url.starts_with("https://") { return }
    let (program, before): (&str, &[&str]) = if cfg!(windows) { ("rundll32", &["url.dll,FileProtocolHandler"]) } else if cfg!(target_os = "macos") { ("open", &[]) } else { ("xdg-open", &[]) };
    if let Err(e) = Command::new(program).args(before).arg(url).spawn() { eprintln!("no se pudo abrir el navegador: {e}") }
}

fn fetch(m: Value, me: Inbox) {
    std::thread::spawn(move || {
        let (status, body) = download(&m).unwrap_or_else(|e| { eprintln!("descarga: {e}"); (0, vec![]) });
        me.tell_with(json!({ "t": "answer", "id": m["id"], "value": status }).to_string(), body);
    });
}
#[cfg(all(feature = "window", not(target_os = "android")))]
fn download(m: &Value) -> Result<(u16, Vec<u8>), Box<dyn std::error::Error>> {
    // Más grande que esto no se descarga nada: la carátula más grande son 2 MiB (covers.ts).
    const MOST: u64 = 4 << 20;
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(PATIENCE)).max_redirects(0).https_only(true).http_status_as_error(false).build().into();
    // Como hace `fetch`: las de las carátulas llevan tildes.
    let url = url::Url::parse(m["url"].as_str().unwrap_or(""))?;
    let mut answer = match m["body"].as_str() {
        Some(body) => agent.post(url.as_str()).content_type("application/json").send(body)?,
        None => agent.get(url.as_str()).call()?,
    };
    Ok((answer.status().as_u16(), answer.body_mut().with_config().limit(MOST).read_to_vec()?))
}
#[cfg(not(all(feature = "window", not(target_os = "android"))))]
fn download(_: &Value) -> Result<(u16, Vec<u8>), &'static str> { Err("aquí no se descarga nada") }

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_un_motor_colgado_no_se_le_espera_para_siempre() {
        let mut hung = if cfg!(windows) { let mut c = Command::new("ping"); c.args(["-n", "30", "127.0.0.1"]); c } else { let mut c = Command::new("sleep"); c.arg("30"); c };
        let child = Mutex::new(hung.stdout(Stdio::null()).spawn().unwrap());
        let from = Instant::now();
        assert_ne!(leaves(&child, Duration::from_millis(50)).unwrap(), 0);
        assert!(from.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn un_motor_callado_no_se_da_por_cerrado() {
        const LIMIT: Duration = Duration::from_millis(100);
        let door = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = door.local_addr().unwrap();
        let engine = std::thread::spawn(move || {
            let mut socket = TcpStream::connect(at).unwrap();
            writeln!(socket, "clave\nhola").unwrap();
            std::thread::sleep(LIMIT * 5);
            writeln!(socket, "sigo").unwrap();
        });
        let (hello, mut lines) = meet(door.accept().unwrap().0, "clave", LIMIT).unwrap().unwrap();
        assert_eq!(hello, "hola");
        assert_eq!(lines.next().unwrap().unwrap(), "sigo");
        engine.join().unwrap();
    }

    #[test]
    fn antes_de_acabar_se_espera_a_los_motores_de_este_proceso() {
        let engine = Here::new();
        let from = Instant::now();
        std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(80)); drop(engine) });
        assert!(saved(PATIENCE));
        assert!(from.elapsed() >= Duration::from_millis(80));

        let _hung = Here::new();
        assert!(!saved(Duration::from_millis(20)), "a uno colgado, tampoco para siempre");
    }
}
