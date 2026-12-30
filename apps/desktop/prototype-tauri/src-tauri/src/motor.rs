// PROTOTIPO (#544). Sin ventana ni Tauri. Dice su puerto y su clave, y para cuando se cierra su entrada. Con --principal es la app
// entera, para verla en un navegador (interfaz.mjs) o probarla sin manos (principal.mjs): lo que se elija lo dice SS_PICK, un archivo.
// Si no, el motor de un juego (SS_ROM, SS_DATA y SS_CORES): el que se mide y el de los tests.
mod clock;
mod core;
mod engine;
mod gl;
mod pace;
mod shell;
use std::io::Read;

fn main() {
    core::full_speed();
    let args: Vec<_> = std::env::args().collect();
    if args.iter().any(|a| a == "--engine") && shell::serve() { return }
    // Un programa de prueba (SS_JS) abre él mismo su juego.
    let program = std::env::var_os("SS_JS").is_some();
    let var = |n: &str| std::env::var(n).unwrap_or_else(|_| if program { String::new() } else { panic!("falta {n}") }).replace('\\', "/");
    if args.iter().any(|a| a == "--principal") {
        let config = serde_json::json!({
            "args": args, "userData": var("SS_DATA"), "resources": var("SS_RESOURCES"), "user": "",
            "platform": if cfg!(windows) { "win32" } else { std::env::consts::OS },
            "workArea": { "x": 0, "y": 0, "width": 1920, "height": 1040 },
        });
        let main = shell::start(config, |what, m, main| {
            println!("{m}");
            if what == "pick" {
                let path = std::env::var("SS_PICK").ok().and_then(|f| std::fs::read_to_string(f).ok());
                main.tell(serde_json::json!({ "t": "answer", "id": m["id"], "value": path.as_deref().map(str::trim) }).to_string());
            }
        });
        println!("{}", main.hello);
        let inbox = main.inbox.clone();
        std::thread::spawn(move || {
            let _ = std::io::stdin().read_to_end(&mut vec![]);
            inbox.stop();
        });
        main.join();
        shell::saved(shell::PATIENCE);
        return;
    }
    let engine = engine::start(var("SS_ROM"), var("SS_DATA"), var("SS_CORES"), true);
    println!("{}", engine.hello);
    let _ = std::io::stdin().read_to_end(&mut vec![]);
    engine.stop();
}
