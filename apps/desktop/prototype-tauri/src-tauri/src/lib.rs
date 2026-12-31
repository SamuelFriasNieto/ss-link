// PROTOTIPO (#548). La app de Android: la ventana de siempre, el proceso principal de siempre en QuickJS (shell.rs) y el motor de
// Rust, en el mismo proceso, que es de un solo juego. La abre android/…/MainActivity.kt, que antes dice cuál. En otro sistema queda vacía.
#![cfg(target_os = "android")]
mod clock;
mod core;
mod engine;
mod gl;
mod pace;
mod shell;
use jni::objects::{JObject, JString};
use jni::JNIEnv;
use std::sync::{atomic::Ordering, Mutex};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

/// La ROM, la carpeta de datos y la que tiene dentro `cores`.
static GAME: Mutex<Option<[String; 3]>> = Mutex::new(None);
static MAIN: Mutex<Option<engine::Engine>> = Mutex::new(None);

#[tauri::mobile_entry_point]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let [rom, data, resources] = GAME.lock().unwrap().take().expect("MainActivity no ha dicho el juego");
            let config = serde_json::json!({ "args": ["ss-link", format!("--rom={rom}")], "userData": data, "resources": resources, "user": "", "platform": "android", "workArea": null });
            let handle = app.handle().clone();
            let main = shell::start(config, move |what, m, main| match (what, handle.get_webview_window("main")) {
                ("open", Some(w)) => { let _ = w.eval(format!("sslinkAndroid.open({})", m["url"])); }
                // Los juegos se añaden en GamesActivity: aquí no se elige ningún archivo.
                ("pick", _) => main.tell(serde_json::json!({ "t": "answer", "id": m["id"], "value": null }).to_string()),
                _ => {}
            });
            let hello = main.hello.clone();
            *MAIN.lock().unwrap() = Some(main);
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .initialization_script(format!("window.__MAIN__ = {hello}"))
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("no se pudo abrir la ventana");
}

/// Qué juego abrir. Por aquí y no por el entorno: al traducir ARM en un emulador, Rust no ve el que cambia Java.
#[no_mangle]
pub extern "system" fn Java_dev_sslink_prototype_MainActivity_setGame<'a>(mut env: JNIEnv<'a>, _this: JObject<'a>, rom: JString<'a>, data: JString<'a>, resources: JString<'a>) {
    *GAME.lock().unwrap() = Some([rom, data, resources].map(|s| env.get_string(&s).unwrap().into()));
}

/// Guarda la partida y espera a que acabe.
#[no_mangle]
pub extern "system" fn Java_dev_sslink_prototype_MainActivity_stopApp(_env: JNIEnv, _this: JObject) {
    // Con la puerta echada: si lo piden dos veces a la vez, la segunda también espera.
    let mut main = MAIN.lock().unwrap();
    if let Some(main) = main.take() {
        main.stop();
    }
    // main.ts no espera a un motor que tarda más de lo suyo, y después de esto se mata el proceso.
    shell::saved(shell::PATIENCE);
}

/// Con la app en segundo plano el juego se queda quieto. El motor sigue, para escribir lo que falte de la partida.
#[no_mangle]
pub extern "system" fn Java_dev_sslink_prototype_MainActivity_pauseGame(_env: JNIEnv, _this: JObject, paused: u8) {
    core::PAUSED.store(paused != 0, Ordering::Relaxed);
}
