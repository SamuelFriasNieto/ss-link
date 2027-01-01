// PROTOTIPO (#544). La app con Tauri: la ventana de siempre, el proceso principal de siempre en QuickJS (shell.rs) y un motor de
// Rust para cada juego, en otro proceso (este mismo .exe con --engine). Admite las opciones de desarrollo de main.ts.
// Con SS_ROM, SS_DATA y SS_CORES es la de medir: solo ese juego, con uno de estos motores (SS_ENGINE):
//   sin definir      el de Rust, en este proceso
//   split            el de Rust, en otro proceso
//   programa|arg     el de siempre, en Bun o en Node
// Las opciones de desarrollo son las de Electron: las lee main.ts y, al medir, la ventana (options.ts). Aquí, solo las de tools/app y
// tools/coop, que manejan la app desde fuera, y la carpeta de la ventana, que va dentro de --data-dir:
//   --remote-debugging-port=0   deja manejar la ventana (solo Windows)
//   --close-with-stdin          al cerrarse su entrada, guarda y sale: no depende del sistema ni de quien la abrió
#![windows_subsystem = "windows"]
mod clock;
mod core;
mod engine;
mod gl;
mod pace;
mod shell;
use std::io::{BufRead, BufReader, Read};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::OnceLock;
use tauri::{AppHandle, LogicalSize, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};

enum Running { Here(engine::Engine), Apart(Child) }

fn flag(name: &str) -> bool { std::env::args().any(|a| a == name) }
/// El valor de `--nombre=valor`.
fn option(name: &str) -> Option<String> {
    std::env::args().find_map(|a| a.strip_prefix(name)?.strip_prefix('=').map(str::to_string))
}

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

/// Lo que se le pide a WebView2, que es Chromium. En Linux y en Android no hay nada de esto.
fn browser_args(muted: bool) -> String {
    // Electron deja sonar sin tocar nada; WebView2, no. Lo primero es lo que wry pone por su cuenta.
    let bench = std::env::var("SS_BENCH").unwrap_or_default();
    let mut args = format!("--autoplay-policy=no-user-gesture-required --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,{bench}");
    if let Some(port) = option("--remote-debugging-port") {
        // Quien la maneja desde fuera la puede tener tapada: sin esto dejaría de pintarse, y las capturas saldrían viejas.
        args += &format!(",CalculateNativeWinOcclusion --remote-debugging-port={port} --disable-renderer-backgrounding --disable-background-timer-throttling --disable-backgrounding-occluded-windows");
    }
    if muted { args += " --mute-audio" }
    args
}

fn main() {
    if std::env::var_os("SS_THROTTLE").is_none() { core::full_speed() }
    if flag("--engine") {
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
    let mut hello: serde_json::Value = serde_json::from_str(&hello).expect("el motor no ha dicho su puerto");
    hello["args"] = std::env::args().skip(1).collect();
    let mut running = Some(running);
    tauri::Builder::default()
        .setup(move |app| {
            let mut window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("ss-link (prototipo Tauri)")
                .inner_size(1280.0, 860.0)
                .initialization_script(format!("window.__ENGINE__ = {hello}"))
                .additional_browser_args(&browser_args(false));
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
            if flag("--close-with-stdin") {
                let app = app.handle().clone();
                std::thread::spawn(move || {
                    let _ = std::io::stdin().read_to_end(&mut vec![]);
                    if !close() { app.exit(0) }
                });
            }
            Ok(())
        })
        .on_window_event(|_, event| if let WindowEvent::CloseRequested { api, .. } = event {
            if close() { api.prevent_close() }
        })
        .run(tauri::generate_context!())
        .expect("no se pudo abrir la ventana");
}

/// Pide a main.ts que cierre: primero el motor guarda. False si ese hilo se ha caído, y entonces se cierra y ya.
fn close() -> bool {
    let main = MAIN.get().filter(|m| !m.ended());
    if let Some(main) = main { main.inbox.stop() }
    main.is_some()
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
    app.clone().run_on_main_thread(move || if let Err(e) = build(&app, &m) { eprintln!("no se pudo abrir la ventana: {e}") })
}
fn build(app: &AppHandle, m: &serde_json::Value) -> tauri::Result<()> {
    let hello = &MAIN.wait().hello;
    let (width, height) = (m["width"].as_f64().unwrap_or(1280.0), m["height"].as_f64().unwrap_or(860.0));
    let mut window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title(m["title"].as_str().unwrap_or("ss-link"))
        .inner_size(width, height)
        .initialization_script(format!("window.__MAIN__ = {hello}"))
        .additional_browser_args(&browser_args(m["muted"] == true));
    let place = m["x"].as_f64().zip(m["y"].as_f64());
    if let Some((x, y)) = place { window = window.position(x, y) }
    if let Some(dir) = option("--data-dir") { window = window.data_directory(PathBuf::from(dir).join("webview")) }
    let window = window.build()?;
    if place.is_some() {
        // En su mitad de la pantalla tiene que caber con los bordes, que en Electron ya van en la medida.
        let (outer, inner, scale) = (window.outer_size()?, window.inner_size()?, window.scale_factor()?);
        let border = |a: u32, b: u32| f64::from(a - b) / scale;
        window.set_size(LogicalSize::new(width - border(outer.width, inner.width), height - border(outer.height, inner.height)))?;
    }
    Ok(())
}

/// Elegir un archivo, con el diálogo del sistema. Con `save`, dónde guardar uno nuevo, y es el nombre que se propone.
fn pick(window: Option<tauri::WebviewWindow>, m: &serde_json::Value, main: engine::Inbox) {
    let text = |k: &str| m[k].as_str().unwrap_or("").to_owned();
    let mut dialog = rfd::FileDialog::new().set_title(text("title"));
    for filter in m["filters"].as_array().into_iter().flatten() {
        let kinds: Vec<_> = filter["extensions"].as_array().into_iter().flatten().filter_map(|e| e.as_str().map(str::to_owned)).collect();
        dialog = dialog.add_filter(filter["name"].as_str().unwrap_or(""), &kinds);
    }
    let save = m["save"].as_str().map(str::to_owned);
    if let Some(name) = &save { dialog = dialog.set_file_name(name) }
    if let Some(dir) = m["dir"].as_str() { dialog = dialog.set_directory(dir.replace('/', std::path::MAIN_SEPARATOR_STR)) }
    if let Some(window) = window { dialog = dialog.set_parent(&window) }
    let id = m["id"].clone();
    std::thread::spawn(move || {
        let path = if save.is_some() { dialog.save_file() } else { dialog.pick_file() }.map(|p| p.display().to_string());
        main.tell(serde_json::json!({ "t": "answer", "id": id, "value": path }).to_string());
    });
}
