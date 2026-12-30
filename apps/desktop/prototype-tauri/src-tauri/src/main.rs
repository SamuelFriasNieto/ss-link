// PROTOTIPO (#544). La app con Tauri: la ventana de siempre, el proceso principal de siempre en QuickJS (shell.rs) y un motor de
// Rust para cada juego, en otro proceso (este mismo .exe con --engine). Admite las opciones de desarrollo de main.ts.
// Con SS_ROM, SS_DATA y SS_CORES es la de medir: solo ese juego, con uno de estos motores (SS_ENGINE):
//   sin definir      el de Rust, en este proceso
//   split            el de Rust, en otro proceso
//   programa|arg     el de siempre, en Bun o en Node
#![windows_subsystem = "windows"]
mod clock;
mod core;
mod engine;
mod pace;
mod shell;
use std::io::{BufRead, BufReader, Read};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::OnceLock;
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};

/// Lo que wry pone por su cuenta, y que suene sin tocar nada: Electron lo deja, y WebView2, no.
const BROWSER: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection, --autoplay-policy=no-user-gesture-required";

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
        if shell::serve() { return }
        let engine = here();
        println!("{}", engine.hello);
        let _ = std::io::stdin().read_to_end(&mut vec![]);
        return engine.stop();
    }
    if std::env::var_os("SS_ROM").is_none() { return app() }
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

static MAIN: OnceLock<engine::Engine> = OnceLock::new();

fn app() {
    tauri::Builder::default()
        .setup(|app| {
            let text = |p: PathBuf| p.display().to_string().trim_start_matches(r"\\?\").replace('\\', "/");
            // La carpeta que tiene dentro `cores`.
            let resources = std::env::var("SS_RESOURCES").map(PathBuf::from).or_else(|_| app.path().resource_dir())?;
            let area = app.primary_monitor()?.map(|m| (m.work_area().to_owned(), m.scale_factor()));
            let area = area.map(|(a, scale)| (a.position.to_logical::<f64>(scale), a.size.to_logical::<f64>(scale)));
            let config = serde_json::json!({
                "args": std::env::args().collect::<Vec<_>>(),
                "userData": text(app.path().app_data_dir()?),
                "resources": text(resources),
                "user": std::env::var("USERNAME").or_else(|_| std::env::var("USER")).unwrap_or_default(),
                "platform": if cfg!(windows) { "win32" } else if cfg!(target_os = "macos") { "darwin" } else { std::env::consts::OS },
                "workArea": area.map(|(at, size)| serde_json::json!({ "x": at.x, "y": at.y, "width": size.width, "height": size.height })),
            });
            let handle = app.handle().clone();
            let _ = MAIN.set(shell::start(config, move |what, m, main| window(&handle, what, m, main)));
            Ok(())
        })
        .on_window_event(|_, event| if let WindowEvent::CloseRequested { api, .. } = event {
            // Primero el motor guarda; después la cierra main.ts. Si ese hilo se ha caído, se cierra y ya.
            let Some(main) = MAIN.get().filter(|m| !m.ended()) else { return };
            api.prevent_close();
            main.inbox.tell(r#"{"t":"close"}"#.into());
        })
        .run(tauri::generate_context!())
        .expect("no se pudo abrir la ventana");
}

fn window(app: &AppHandle, what: &str, m: &serde_json::Value, main: &engine::Inbox) {
    let shown = app.get_webview_window("main");
    let done = match (what, shown) {
        ("window", _) => open(app.clone(), m.clone()),
        ("destroy", Some(w)) => w.destroy(),
        ("eval", Some(w)) => w.eval(m["js"].as_str().unwrap_or("")),
        ("focus", Some(w)) => w.unminimize().and_then(|_| w.show()).and_then(|_| w.set_focus()),
        ("quit", _) => { app.exit(0); Ok(()) }
        ("pick", shown) => { pick(shown, m, main.clone()); Ok(()) }
        _ => Ok(()),
    };
    if let Err(e) = done { eprintln!("ventana ({what}): {e}") }
}

fn open(app: AppHandle, m: serde_json::Value) -> tauri::Result<()> {
    app.clone().run_on_main_thread(move || {
        let hello = &MAIN.wait().hello;
        let mute = if m["muted"] == true { "--mute-audio" } else { "" };
        let browser = format!("{BROWSER} {mute} {}", std::env::var("SS_BENCH").unwrap_or_default());
        let mut window = WebviewWindowBuilder::new(&app, "main", WebviewUrl::App("index.html".into()))
            .title(m["title"].as_str().unwrap_or("ss-link"))
            .inner_size(m["width"].as_f64().unwrap_or(1280.0), m["height"].as_f64().unwrap_or(860.0))
            .initialization_script(format!("window.__MAIN__ = {hello}"))
            .additional_browser_args(&browser);
        if let (Some(x), Some(y)) = (m["x"].as_f64(), m["y"].as_f64()) { window = window.position(x, y) }
        if let Ok(dir) = std::env::var("SS_WEBVIEW") { window = window.data_directory(dir.into()) }
        if let Err(e) = window.build() { eprintln!("no se pudo abrir la ventana: {e}") }
    })
}

/// Elegir un archivo, con el diálogo del sistema.
fn pick(window: Option<tauri::WebviewWindow>, m: &serde_json::Value, main: engine::Inbox) {
    let text = |k: &str| m[k].as_str().unwrap_or("").to_owned();
    let kinds: Vec<_> = m["extensions"].as_array().into_iter().flatten().filter_map(|e| e.as_str().map(str::to_owned)).collect();
    let mut dialog = rfd::FileDialog::new().set_title(text("title")).add_filter(text("name"), &kinds);
    if let Some(dir) = m["dir"].as_str() { dialog = dialog.set_directory(dir.replace('/', std::path::MAIN_SEPARATOR_STR)) }
    if let Some(window) = window { dialog = dialog.set_parent(&window) }
    let id = m["id"].clone();
    std::thread::spawn(move || {
        let path = dialog.pick_file().map(|p| p.display().to_string());
        main.tell(serde_json::json!({ "t": "answer", "id": id, "value": path }).to_string());
    });
}
