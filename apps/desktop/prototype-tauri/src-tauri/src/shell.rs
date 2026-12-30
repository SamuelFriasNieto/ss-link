// Lo que el proceso principal (src/main/main.ts, en QuickJS: quickjs/main.ts) pide al sistema: un proceso para cada juego,
// descargar y abrir el navegador. La ventana la pone quien lo arranca: main.rs, lib.rs o, sin ventana, motor.rs.
use crate::engine::{engine_script, launch, Engine, Inbox, Start};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::process::{Command, Stdio};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

/// El proceso del motor tiene este tiempo para arrancar y, cuando ya se le ha dicho que pare, para salir.
const PATIENCE: Duration = Duration::from_secs(10);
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
            // Sin nadie al otro lado, el motor guarda y sale.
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

/// Un motor nuevo. Lo que se mande por el canal le llega cuando esté listo; al soltarlo, el motor guarda y acaba.
fn fork(id: u64, me: Inbox) -> Sender<String> {
    let (to, orders) = channel();
    std::thread::spawn(move || {
        // En Android ya hay un proceso por juego: el de la ventana.
        let here = cfg!(target_os = "android") || std::env::var("SS_ENGINE").as_deref() == Ok("here");
        let code = if here { inside(id, &me, orders) } else { apart(id, &me, orders).unwrap_or_else(|e| { eprintln!("el proceso del motor: {e}"); 1 }) };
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
    let (mut lines, mut to) = loop {
        if let Ok((socket, _)) = door.accept() {
            socket.set_nonblocking(false)?;
            socket.set_nodelay(true)?;
            socket.set_read_timeout(Some(PATIENCE))?;
            let to = socket.try_clone()?;
            let mut lines = BufReader::new(socket).lines();
            if lines.next().is_some_and(|l| l.is_ok_and(|l| l == key)) { break (lines, to) }
        }
        if let Some(status) = child.try_wait()? { return Ok(status.code().unwrap_or(-1)) }
        if asked.elapsed() > PATIENCE {
            let _ = child.kill();
            return Err(std::io::Error::other("no ha arrancado"));
        }
        std::thread::sleep(Duration::from_millis(5));
    };
    let hello = lines.next().ok_or_else(|| std::io::Error::other("no ha dicho su puerto"))??;
    me.tell(format!(r#"{{"t":"hello","id":{id},"hello":{hello}}}"#));
    to.set_read_timeout(None)?;
    std::thread::spawn(move || {
        for order in orders { if writeln!(to, "{order}").is_err() { return } }
        let _ = to.shutdown(std::net::Shutdown::Write);
    });
    for m in lines.map_while(Result::ok) { me.tell(format!(r#"{{"t":"child","id":{id},"m":{m}}}"#)) }
    // Ha cerrado: o ha acabado o se ha caído.
    let gone = Instant::now();
    loop {
        if let Some(status) = child.try_wait()? { return Ok(status.code().unwrap_or(-1)) }
        if gone.elapsed() > PATIENCE { child.kill()? }
        std::thread::sleep(Duration::from_millis(5));
    }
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
