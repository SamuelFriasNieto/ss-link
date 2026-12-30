// PROTOTIPO (#548). La app de Android: la ventana de siempre y el motor de Rust, en el mismo proceso. La abre
// android/…/MainActivity.kt, que antes dice qué juego es. En otro sistema queda vacía.
#![cfg(target_os = "android")]
mod clock;
mod core;
mod engine;
use jni::objects::{JObject, JString};
use jni::JNIEnv;
use std::sync::{atomic::Ordering, Mutex};
use tauri::{WebviewUrl, WebviewWindowBuilder};

/// La ROM, la carpeta de datos y la de núcleos.
static GAME: Mutex<Option<[String; 3]>> = Mutex::new(None);
static ENGINE: Mutex<Option<engine::Engine>> = Mutex::new(None);

#[tauri::mobile_entry_point]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let [rom, data, cores] = GAME.lock().unwrap().take().expect("MainActivity no ha dicho el juego");
            let engine = engine::start(rom, data, cores, true);
            let hello = engine.hello.clone();
            *ENGINE.lock().unwrap() = Some(engine);
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .initialization_script(format!("window.__ENGINE__ = {hello}"))
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("no se pudo abrir la ventana");
}

/// Qué juego abrir. Por aquí y no por el entorno: al traducir ARM en un emulador, Rust no ve el que cambia Java.
#[no_mangle]
pub extern "system" fn Java_dev_sslink_prototype_MainActivity_setGame<'a>(mut env: JNIEnv<'a>, _this: JObject<'a>, rom: JString<'a>, data: JString<'a>, cores: JString<'a>) {
    *GAME.lock().unwrap() = Some([rom, data, cores].map(|s| env.get_string(&s).unwrap().into()));
}

/// Guarda la partida y espera a que acabe.
#[no_mangle]
pub extern "system" fn Java_dev_sslink_prototype_MainActivity_stopEngine(_env: JNIEnv, _this: JObject) {
    if let Some(engine) = ENGINE.lock().unwrap().take() {
        engine.stop();
    }
}

/// Con la app en segundo plano el juego se queda quieto. El motor sigue, para escribir lo que falte de la partida.
#[no_mangle]
pub extern "system" fn Java_dev_sslink_prototype_MainActivity_pauseGame(_env: JNIEnv, _this: JObject, paused: u8) {
    core::PAUSED.store(paused != 0, Ordering::Relaxed);
}
