// Que el móvil dé al motor la velocidad que necesita. El motor trabaja a ratos, un poco en cada refresco, y Android, que solo ve
// un hilo casi parado, baja el procesador: la misma imagen pasa de costar 10 ms a costar 30, y llega tarde. Aquí se le dice
// cuánto tenía que tardar cada tanda y cuánto ha tardado (ADPF, desde Android 13). Fuera de Android no hace nada.
// La prioridad no se toca: estos hilos ya heredan la de la pantalla, que es la más alta que tiene una app.
use std::path::Path;
use std::time::Duration;

/// Como se llaman los hilos del juego. En Linux, el que abre un núcleo hereda el nombre de quien lo carga.
const NAME: &str = "ss-motor";

/// Los hilos de este proceso que se llaman así. `tasks`: /proc/self/task.
fn threads(tasks: &Path, name: &str) -> Vec<i32> {
    let mut all: Vec<i32> = std::fs::read_dir(tasks).into_iter().flatten().flatten()
        .filter(|t| std::fs::read_to_string(t.path().join("comm")).is_ok_and(|n| n.trim() == name))
        .filter_map(|t| t.file_name().to_str()?.parse().ok())
        .collect();
    all.sort_unstable();
    all
}

/// Lo que han tardado las últimas tandas: la de en medio y la peor de cada cien, en ms.
fn summary(took: &mut [f32]) -> Option<(f32, f32)> {
    took.sort_unstable_by(f32::total_cmp);
    Some((*took.get(took.len() / 2)?, *took.get(took.len() * 99 / 100)?))
}

#[cfg(not(target_os = "android"))]
mod system {
    pub fn name_thread(_: &str) {}
    pub fn asked() -> String { String::new() }
    pub struct Session;
    impl Session {
        pub fn new(_: &[i32], _: i64) -> Option<Session> { None }
        pub fn report(&self, _: i64) {}
    }
}

#[cfg(target_os = "android")]
mod system {
    use libloading::Library;
    use std::ffi::{c_char, c_int, c_void, CStr, CString};
    extern "C" {
        fn prctl(option: c_int, ...) -> c_int;
        fn __system_property_get(name: *const c_char, value: *mut c_char) -> c_int;
    }
    pub fn name_thread(name: &str) {
        const PR_SET_NAME: c_int = 15;
        let name = CString::new(name).unwrap();
        unsafe { prctl(PR_SET_NAME, name.as_ptr()) };
    }
    /// Para comparar (ritmo.mjs): `off` lo quita, `log` cuenta lo que tarda.
    pub fn asked() -> String {
        let mut value = [0 as c_char; 92];
        unsafe {
            __system_property_get(c"debug.sslink.pace".as_ptr(), value.as_mut_ptr());
            CStr::from_ptr(value.as_ptr()).to_string_lossy().into_owned()
        }
    }

    /// Una sesión de APerformanceHint. Las funciones se buscan: antes de Android 13 no están.
    pub struct Session { lib: Library, at: *mut c_void }
    impl Session {
        pub fn new(threads: &[i32], target: i64) -> Option<Session> {
            unsafe {
                let lib = Library::new("libandroid.so").ok()?;
                let manager = lib.get::<unsafe extern "C" fn() -> *mut c_void>(b"APerformanceHint_getManager").ok()?();
                if manager.is_null() { return None }
                let at = lib.get::<unsafe extern "C" fn(*mut c_void, *const i32, usize, i64) -> *mut c_void>(b"APerformanceHint_createSession").ok()?(manager, threads.as_ptr(), threads.len(), target);
                (!at.is_null()).then_some(Session { lib, at })
            }
        }
        pub fn report(&self, took: i64) {
            unsafe { if let Ok(f) = self.lib.get::<unsafe extern "C" fn(*mut c_void, i64) -> c_int>(b"APerformanceHint_reportActualWorkDuration") { f(self.at, took); } }
        }
    }
    impl Drop for Session {
        fn drop(&mut self) {
            unsafe { if let Ok(f) = self.lib.get::<unsafe extern "C" fn(*mut c_void)>(b"APerformanceHint_closeSession") { f(self.at) } }
        }
    }
}

/// Este hilo es del juego, y los que abra desde ahora, también.
pub fn mine() { system::name_thread(NAME) }

pub struct Pace { session: Option<system::Session>, threads: Vec<i32>, off: bool, batches: u32, took: Vec<f32> }
impl Pace {
    /// Una imagen tiene que estar hecha y en la ventana antes del refresco siguiente, a 16,7 ms: de ellos, unos 4 son del viaje y de pintarla.
    const TARGET: Duration = Duration::from_millis(12);
    /// Cada cuántas tandas se vuelve a mirar qué hilos hay: el núcleo cambia los suyos al cargar un estado. Unos 5 segundos.
    const LOOK_EVERY: u32 = 300;

    pub fn new() -> Pace { Pace { session: None, threads: vec![], off: false, batches: 0, took: vec![] } }

    /// Lo que ha tardado una tanda: lo que se emula en un refresco.
    pub fn batch(&mut self, took: Duration) {
        if cfg!(not(target_os = "android")) { return }
        if self.batches % Self::LOOK_EVERY == 0 { self.look() }
        self.batches = self.batches.wrapping_add(1);
        self.took.push(took.as_secs_f32() * 1000.0);
        if let Some(s) = &self.session { s.report(took.as_nanos() as i64) }
    }

    fn look(&mut self) {
        let asked = system::asked();
        if asked.contains("log") {
            if let Some((middle, worst)) = summary(&mut self.took) {
                eprintln!("RITMO {{\"off\":{},\"adpf\":{},\"hilos\":{},\"mediana\":{middle:.1},\"p99\":{worst:.1}}}", self.off, self.session.is_some(), self.threads.len());
            }
        }
        self.took.clear();
        let (threads, off) = (threads(Path::new("/proc/self/task"), NAME), asked.contains("off"));
        if (&threads, off) == (&self.threads, self.off) { return }
        self.session = None;
        if !off { self.session = system::Session::new(&threads, Self::TARGET.as_nanos() as i64) }
        (self.threads, self.off) = (threads, off);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn los_hilos_del_juego_por_su_nombre() {
        let tasks = std::env::temp_dir().join(format!("ss-hilos-{}", std::process::id()));
        for (tid, name) in [("30", "ss-motor\n"), ("7", "ss-motor\n"), ("8", "Chrome_IOThread\n")] {
            std::fs::create_dir_all(tasks.join(tid)).unwrap();
            std::fs::write(tasks.join(tid).join("comm"), name).unwrap();
        }
        let found = threads(&tasks, NAME);
        std::fs::remove_dir_all(&tasks).unwrap();
        assert_eq!(found, [7, 30]);
        assert!(threads(&tasks, NAME).is_empty(), "sin /proc, ninguno");
    }

    #[test]
    fn lo_que_tarda_la_de_en_medio_y_la_peor_de_cada_cien() {
        let mut took: Vec<f32> = (1..=100).rev().map(|n| n as f32).collect();
        assert_eq!(summary(&mut took), Some((51.0, 100.0)));
        assert_eq!(summary(&mut []), None);
    }
}
