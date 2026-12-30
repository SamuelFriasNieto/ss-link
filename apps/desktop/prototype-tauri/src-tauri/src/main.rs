// PROTOTIPO (#544). La ventana de siempre, con uno de estos motores (SS_ENGINE):
//   sin definir      el de Rust, en este proceso
//   split            el de Rust, en otro proceso (este mismo .exe con --engine)
//   programa|arg     el de siempre, en Bun o en Node
// Opciones de desarrollo, las mismas que en Electron y que tools/coop y tools/app:
//   --rom=<rom> --data-dir=<carpeta>   en vez de SS_ROM y SS_DATA
//   --side=left|right                  la mitad de la pantalla que ocupa la ventana
//   --muted                            sin sonido
//   --remote-debugging-port=0          deja manejar la ventana desde fuera (solo Windows)
//   --close-with-stdin                 al cerrarse su entrada, guarda y sale: no depende del sistema ni de quien la abrió
//   --room, --rooms-url, --speed y --resolution las lee la ventana (options.ts)
#![windows_subsystem = "windows"]
mod core;
mod engine;
mod gl;
use std::io::{BufRead, BufReader, Read};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use tauri::{PhysicalPosition, PhysicalSize, RunEvent, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

enum Running { Here(engine::Engine), Apart(Child) }

fn flag(name: &str) -> bool { std::env::args().any(|a| a == name) }
/// El valor de `--nombre=valor`.
fn option(name: &str) -> Option<String> {
    std::env::args().find_map(|a| a.strip_prefix(name)?.strip_prefix('=').map(str::to_string))
}
fn data_dir() -> Option<String> { option("--data-dir").or_else(|| std::env::var("SS_DATA").ok()) }

fn here() -> engine::Engine {
    let need = |v: Option<String>, n: &str| v.unwrap_or_else(|| panic!("falta {n}")).replace('\\', "/");
    let rom = option("--rom").or_else(|| std::env::var("SS_ROM").ok());
    engine::start(need(rom, "--rom"), need(data_dir(), "--data-dir"), need(std::env::var("SS_CORES").ok(), "SS_CORES"), std::env::var("SS_WORKER").as_deref() != Ok("0"))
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

/// Lo que se le pide a WebView2, que es Chromium. En Linux y en Android no hay nada de esto.
fn browser_args() -> String {
    // Electron deja sonar sin tocar nada; WebView2, no. Lo primero es lo que wry pone por su cuenta.
    let bench = std::env::var("SS_BENCH").unwrap_or_default();
    let mut args = format!("--autoplay-policy=no-user-gesture-required --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,{bench}");
    if let Some(port) = option("--remote-debugging-port") {
        // Quien la maneja desde fuera la puede tener tapada: sin esto dejaría de pintarse, y las capturas saldrían viejas.
        args += &format!(",CalculateNativeWinOcclusion --remote-debugging-port={port} --disable-renderer-backgrounding --disable-background-timer-throttling --disable-backgrounding-occluded-windows");
    }
    if flag("--muted") { args += " --mute-audio" }
    args
}

/// Media pantalla: una ventana tapada por la otra no se refresca, y su juego iría a tirones.
fn half(window: &WebviewWindow, side: &str) -> tauri::Result<()> {
    let Some(screen) = window.primary_monitor()? else { return Ok(()) };
    let (area, width) = (screen.work_area(), screen.work_area().size.width / 2);
    let (outer, inner) = (window.outer_size()?, window.inner_size()?);
    let (w, h) = (outer.width - inner.width, outer.height - inner.height); // los bordes
    window.set_size(PhysicalSize::new(width - w, area.size.height - h))?;
    window.set_position(PhysicalPosition::new(area.position.x + if side == "right" { width as i32 } else { 0 }, area.position.y))
}

fn main() {
    if std::env::var_os("SS_THROTTLE").is_none() { core::full_speed() }
    if flag("--engine") {
        let engine = here();
        println!("{}", engine.hello);
        let _ = std::io::stdin().read_to_end(&mut vec![]);
        return engine.stop();
    }
    let (running, hello) = match std::env::var("SS_ENGINE") {
        Ok(line) => apart(&line),
        Err(_) => { let e = here(); let h = e.hello.clone(); (Running::Here(e), h) }
    };
    let mut hello: serde_json::Value = serde_json::from_str(&hello).expect("el motor no ha dicho su puerto");
    hello["args"] = std::env::args().skip(1).collect();
    let mut running = Some(running);
    tauri::Builder::default()
        .setup(move |app| {
            let mut window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("ss-link (prototipo Tauri)")
                .inner_size(1280.0, 860.0)
                .initialization_script(format!("window.__ENGINE__ = {hello}"))
                .additional_browser_args(&browser_args());
            if let Some(dir) = data_dir() {
                window = window.data_directory(PathBuf::from(dir).join("webview"));
            }
            let window = window.build()?;
            if let Some(side) = option("--side") { half(&window, &side)? }
            if flag("--close-with-stdin") {
                let app = app.handle().clone();
                std::thread::spawn(move || {
                    let _ = std::io::stdin().read_to_end(&mut vec![]);
                    app.exit(0);
                });
            }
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
