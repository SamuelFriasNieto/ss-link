// Que el móvil dé al motor la velocidad que necesita. El motor trabaja a ratos, un poco en cada refresco, y Android, que solo ve
// un hilo casi parado, baja el procesador: la misma imagen pasa de costar 10 ms a costar 30, y llega tarde. Aquí se le dice
// cuánto tenía que tardar cada tanda y cuánto ha tardado (ADPF, desde Android 13). No todos los móviles lo
// traen, aunque tengan Android 14: en esos, el motor se queda en los núcleos rápidos. Si no, Android lo pasa a ratos a los lentos,
// y esa imagen cuesta más del doble. Fuera de Android no hace nada.
// La prioridad del juego no se toca: sus hilos ya heredan la de la pantalla, que es la más alta que tiene una app. También la heredan los
// que Azahar (3DS) usa para preparar gráficos por adelantado, y le quitaban el sitio: a esos se les baja y se van a los núcleos lentos.
use std::path::Path;
use std::time::Duration;

/// Como se llaman los hilos del juego. En Linux, el que abre un núcleo hereda el nombre de quien lo carga.
const NAME: &str = "ss-motor";

/// Los que hacen esperar al juego: los suyos y el de Azahar que da las órdenes a la gráfica.
const GAME: [&str; 2] = [NAME, "VulkanWorker"];
/// Los de Azahar que adelantan trabajo sin que nadie lo espere (parche 03). Los «Urgent workers» no están: a esos sí los espera.
/// Linux corta los nombres a 15 letras.
const AHEAD: [&str; 3] = ["Pipeline worker", "Shader workers", "Disk Shader Cac"];

/// Los hilos de este proceso que se llaman así. `tasks`: /proc/self/task.
fn threads(tasks: &Path, names: &[&str]) -> Vec<i32> {
    let mut all: Vec<i32> = std::fs::read_dir(tasks).into_iter().flatten().flatten()
        .filter(|t| std::fs::read_to_string(t.path().join("comm")).is_ok_and(|n| names.contains(&n.trim())))
        .filter_map(|t| t.file_name().to_str()?.parse().ok())
        .collect();
    all.sort_unstable();
    all
}

/// Los procesadores que no son de los más lentos, por lo que puede cada uno. Ninguno si son todos iguales: no hay nada que elegir.
fn fast(power: &[u32]) -> Vec<usize> {
    let least = power.iter().min().copied().unwrap_or(0);
    (0..power.len()).filter(|&i| power[i] > least).collect()
}
/// Lo que puede cada procesador. `cpus`: /sys/devices/system/cpu. Vacío si no se sabe el de alguno.
fn power(cpus: &Path) -> Vec<u32> {
    let read = |i: usize, file: &str| std::fs::read_to_string(cpus.join(format!("cpu{i}/{file}"))).ok()?.trim().parse::<u32>().ok();
    let count = (0..).take_while(|i| cpus.join(format!("cpu{i}")).exists()).count();
    ["cpu_capacity", "cpufreq/cpuinfo_max_freq"].iter()
        .find_map(|file| (0..count).map(|i| read(i, file)).collect::<Option<Vec<_>>>())
        .unwrap_or_default()
}

/// Lo que han tardado las últimas tandas: la de en medio, la peor de cada cien y la peor de todas, en ms.
fn summary(took: &mut [f32]) -> Option<(f32, f32, f32)> {
    took.sort_unstable_by(f32::total_cmp);
    Some((*took.get(took.len() / 2)?, *took.get(took.len() * 99 / 100)?, *took.last()?))
}

#[cfg(not(target_os = "android"))]
mod system {
    pub fn name_thread(_: &str) {}
    pub fn asked() -> String { String::new() }
    pub fn only_on(_: &[i32], _: &[usize]) {}
    pub fn yielding(_: &[i32]) {}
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
        fn setpriority(which: c_int, who: u32, priority: c_int) -> c_int;
        fn sched_setaffinity(thread: c_int, size: usize, mask: *const u64) -> c_int;
        fn __system_property_get(name: *const c_char, value: *mut c_char) -> c_int;
    }
    pub fn name_thread(name: &str) {
        const PR_SET_NAME: c_int = 15;
        let name = CString::new(name).unwrap();
        unsafe { prctl(PR_SET_NAME, name.as_ptr()) };
    }
    /// Estos hilos corren solo en estos procesadores.
    pub fn only_on(threads: &[i32], cpus: &[usize]) {
        let mask = cpus.iter().filter(|&&i| i < 64).fold(0u64, |m, i| m | 1 << i);
        for t in threads {
            if unsafe { sched_setaffinity(*t, 8, &mask) } != 0 { eprintln!("no se pudo elegir procesador: {}", std::io::Error::last_os_error()) }
        }
    }
    /// Estos hilos dejan pasar a los demás.
    pub fn yielding(threads: &[i32]) {
        const PRIO_PROCESS: c_int = 0;
        for t in threads { unsafe { setpriority(PRIO_PROCESS, *t as u32, 10) }; }
    }
    /// Para comparar (medir.mjs): `off` lo quita, `log` cuenta lo que tarda.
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

pub struct Pace { session: Option<system::Session>, power: Vec<u32>, threads: Vec<i32>, ahead: Vec<i32>, off: bool, batches: u32, took: Vec<f32>, inside: Duration }
impl Pace {
    /// Una imagen tiene que estar hecha y en la ventana antes del refresco siguiente, a 16,7 ms: de ellos, unos 4 son del viaje y de pintarla.
    const TARGET: Duration = Duration::from_millis(12);
    /// Cada cuántas tandas se vuelve a mirar qué hilos hay: el núcleo cambia los suyos al cargar un estado. Unos 5 segundos.
    const LOOK_EVERY: u32 = 300;

    pub fn new() -> Pace { Pace { session: None, power: power(Path::new("/sys/devices/system/cpu")), threads: vec![], ahead: vec![], off: false, batches: 0, took: vec![], inside: Duration::ZERO } }

    /// El núcleo puede haber cambiado sus hilos: se miran en la próxima tanda, sin esperar a la siguiente vuelta.
    pub fn look_again(&mut self) { self.batches = 0 }

    /// Lo que ha tardado una tanda: lo que se emula en un refresco. `inside`: cuánto de eso ha sido del núcleo.
    pub fn batch(&mut self, took: Duration, inside: Duration) {
        if cfg!(not(target_os = "android")) { return }
        if self.batches % Self::LOOK_EVERY == 0 { self.look() }
        self.batches = self.batches.wrapping_add(1);
        self.took.push(took.as_secs_f32() * 1000.0);
        self.inside += inside;
        if let Some(s) = &self.session { s.report(took.as_nanos() as i64) }
    }

    fn look(&mut self) {
        let asked = system::asked();
        if asked.contains("log") {
            let mean = |all: f32| all / self.took.len().max(1) as f32;
            let (batch, core) = (mean(self.took.iter().sum()), mean(self.inside.as_secs_f32() * 1000.0));
            if let Some((middle, p99, worst)) = summary(&mut self.took) {
                eprintln!("RITMO {{\"off\":{},\"adpf\":{},\"rapidos\":{},\"hilos\":{},\"mediana\":{middle:.1},\"p99\":{p99:.1},\"peor\":{worst:.1},\"media\":{batch:.1},\"nucleo\":{core:.1}}}", self.off, self.session.is_some(), fast(&self.power).len(), self.threads.len());
            }
        }
        self.took.clear();
        self.inside = Duration::ZERO;
        let tasks = Path::new("/proc/self/task");
        let (threads, ahead, off) = (threads(tasks, &GAME), threads(tasks, &AHEAD), asked.contains("off"));
        if (&threads, &ahead, off) == (&self.threads, &self.ahead, self.off) { return }
        self.session = None;
        if !off { self.session = system::Session::new(&threads, Self::TARGET.as_nanos() as i64) }
        let fast = fast(&self.power);
        if !fast.is_empty() {
            let all: Vec<usize> = (0..self.power.len()).collect();
            let slow: Vec<usize> = all.iter().copied().filter(|i| !fast.contains(i)).collect();
            system::only_on(&threads, if off || self.session.is_some() { &all } else { &fast });
            system::only_on(&ahead, if off { &all } else { &slow });
        }
        if !off { system::yielding(&ahead) }
        (self.threads, self.ahead, self.off) = (threads, ahead, off);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn los_hilos_del_juego_por_su_nombre() {
        let tasks = std::env::temp_dir().join(format!("ss-hilos-{}", std::process::id()));
        for (tid, name) in [("30", "ss-motor\n"), ("7", "VulkanWorker\n"), ("8", "Chrome_IOThread\n"), ("9", "Pipeline worker\n"), ("10", "Urgent workers\n")] {
            std::fs::create_dir_all(tasks.join(tid)).unwrap();
            std::fs::write(tasks.join(tid).join("comm"), name).unwrap();
        }
        let (game, ahead) = (threads(&tasks, &GAME), threads(&tasks, &AHEAD));
        std::fs::remove_dir_all(&tasks).unwrap();
        assert_eq!((game, ahead), (vec![7, 30], vec![9]));
        assert!(threads(&tasks, &GAME).is_empty(), "sin /proc, ninguno");
    }

    #[test]
    fn los_procesadores_rapidos_son_todos_menos_los_del_grupo_mas_lento() {
        assert_eq!(fast(&[439, 439, 439, 439, 439, 439, 1024, 1024]), [6, 7]);
        assert_eq!(fast(&[300, 300, 700, 700, 1024]), [2, 3, 4]);
        assert!(fast(&[1024; 8]).is_empty());
        assert!(fast(&[]).is_empty());
    }

    #[test]
    fn lo_que_puede_cada_procesador_o_su_velocidad_si_no_lo_dice() {
        let cpus = std::env::temp_dir().join(format!("ss-procesadores-{}", std::process::id()));
        for (i, capacity) in ["439\n", "1024\n"].iter().enumerate() {
            std::fs::create_dir_all(cpus.join(format!("cpu{i}/cpufreq"))).unwrap();
            std::fs::write(cpus.join(format!("cpu{i}/cpu_capacity")), capacity).unwrap();
            std::fs::write(cpus.join(format!("cpu{i}/cpufreq/cpuinfo_max_freq")), format!("{}\n", 1_800_000 + i)).unwrap();
        }
        let first = power(&cpus);
        std::fs::remove_file(cpus.join("cpu1/cpu_capacity")).unwrap();
        let second = power(&cpus);
        std::fs::remove_dir_all(&cpus).unwrap();
        assert_eq!(first, [439, 1024]);
        assert_eq!(second, [1_800_000, 1_800_001]);
        assert!(power(&cpus).is_empty());
    }

    #[test]
    fn lo_que_tardan_la_de_en_medio_la_peor_de_cada_cien_y_la_peor() {
        let mut took: Vec<f32> = (1..=200).rev().map(|n| n as f32).collect();
        assert_eq!(summary(&mut took), Some((101.0, 199.0, 200.0)));
        assert_eq!(summary(&mut []), None);
    }
}
