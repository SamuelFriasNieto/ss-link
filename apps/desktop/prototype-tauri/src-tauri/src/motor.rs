// PROTOTIPO (#544). El motor sin ventana ni Tauri. Dice su puerto y su clave, y para cuando se cierra su entrada.
mod core;
mod engine;
mod gl;
use std::io::Read;

fn main() {
    core::full_speed();
    // Un programa de prueba (SS_JS) abre él mismo su juego.
    let program = std::env::var_os("SS_JS").is_some();
    let var = |n: &str| std::env::var(n).unwrap_or_else(|_| if program { String::new() } else { panic!("falta {n}") }).replace('\\', "/");
    let engine = engine::start(var("SS_ROM"), var("SS_DATA"), var("SS_CORES"), true);
    println!("{}", engine.hello);
    let _ = std::io::stdin().read_to_end(&mut vec![]);
    engine.stop();
}
