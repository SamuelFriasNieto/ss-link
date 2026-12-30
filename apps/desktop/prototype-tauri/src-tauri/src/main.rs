// PROTOTIPO (#544). La ventana de siempre, con uno de estos motores (SS_ENGINE):
//   sin definir      el de Rust, en este proceso
//   split            el de Rust, en otro proceso (este mismo .exe con --engine)
//   programa|arg     el de siempre, en Bun o en Node
#![windows_subsystem = "windows"]
mod clock;
mod core;
mod engine;
use std::io::{BufRead, BufReader, Read};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use tauri::{RunEvent, WebviewUrl, WebviewWindowBuilder};

enum Running { Here(engine::Engine), Apart(Child) }

fn here() -> engine::Engine {
    let var = |n: &str| std::env::var(n).unwrap_or_else(|_| panic!("falta {n}")).replace('\\', "/");
    engine::start(var("SS_ROM"), var("SS_DATA"), var("SS_CORES"), std::env::var("SS_WORKER").as_deref() != Ok("0"))
}

fn apart(line: &str) -> (Running, String) {
    let me = std::env::current_exe().unwrap().display().to_string();
    let line = if line == "split" { format!("{me}|--engine") } else { line.to_string() };
    let mut parts = line.split('|');
    let mut command = Command::new(parts.next().unwrap());
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000); // sin consola
    // Su entrada queda abierta mientras viva esta app: al cerrarse, el motor guarda y sale.
    let mut child = command.args(parts).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().expect("no arranca el motor");
    let mut out = BufReader::new(child.stdout.take().unwrap());
    let mut hello = String::new();
    out.read_line(&mut hello).unwrap();
    std::thread::spawn(move || for _ in out.lines() {}); // que no se llene
    (Running::Apart(child), hello)
}

fn main() {
    if std::env::var_os("SS_THROTTLE").is_none() { core::full_speed() }
    if std::env::args().any(|a| a == "--engine") {
        let engine = here();
        println!("{}", engine.hello);
        let _ = std::io::stdin().read_to_end(&mut vec![]);
        return engine.stop();
    }
    let (running, hello) = match std::env::var("SS_ENGINE") {
        Ok(line) => apart(&line),
        Err(_) => { let e = here(); let h = e.hello.clone(); (Running::Here(e), h) }
    };
    let hello: serde_json::Value = serde_json::from_str(&hello).expect("el motor no ha dicho su puerto");
    let mut running = Some(running);
    tauri::Builder::default()
        .setup(move |app| {
            let mut window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("ss-link (prototipo Tauri)")
                .inner_size(1280.0, 860.0)
                .initialization_script(format!("window.__ENGINE__ = {hello}"))
                // Electron deja sonar sin tocar nada; WebView2, no. Lo primero es lo que wry pone por su cuenta.
                .additional_browser_args(&format!("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,{} --autoplay-policy=no-user-gesture-required", std::env::var("SS_BENCH").unwrap_or_default()));
            if let Ok(dir) = std::env::var("SS_DATA") {
                window = window.data_directory(PathBuf::from(dir).join("webview"));
            }
            window.build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("no se pudo abrir la ventana")
        .run(move |_, event| if let RunEvent::Exit = event {
            match running.take() {
                Some(Running::Here(e)) => e.stop(),
                Some(Running::Apart(mut c)) => { drop(c.stdin.take()); let _ = c.wait(); }
                None => {}
            }
        });
}
