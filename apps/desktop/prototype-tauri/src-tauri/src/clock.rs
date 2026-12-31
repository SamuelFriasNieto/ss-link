// La hora de la consola (ADR 0026): melonDS y mGBA leen la hora local de su biblioteca de C, así que se les cambia la zona
// horaria. Cuál toca lo decide core-clock.ts, igual que en Electron.

/// La de `msvcrt.dll`, que es la que usan los núcleos. La del resto de la app es otra, y no cambia.
#[cfg(windows)]
mod system {
    use libloading::Library;
    use std::sync::OnceLock;

    /// Lo que el motor cambia, y cómo estaba. Las direcciones valen mientras viva el proceso: la biblioteca no se suelta.
    struct Zone { timezone: usize, daylight: usize, original: (i32, i32) }
    static ZONE: OnceLock<Option<Zone>> = OnceLock::new();

    fn find() -> Option<Zone> {
        unsafe {
            let lib = Library::new("msvcrt.dll").ok()?;
            let timezone = *lib.get::<*mut i32>(b"_timezone").ok()?;
            let daylight = *lib.get::<*mut i32>(b"_daylight").ok()?;
            std::mem::forget(lib);
            Some(Zone { timezone: timezone as usize, daylight: daylight as usize, original: (timezone.read(), daylight.read()) })
        }
    }
    /// Segundos que se restan a la hora universal, sin horario de verano. None: la del equipo.
    pub fn set(west: Option<i32>) {
        let Some(z) = ZONE.get_or_init(find) else { return eprintln!("no está la zona horaria de msvcrt.dll") };
        let (timezone, daylight) = west.map_or(z.original, |w| (w, 0));
        unsafe {
            (z.timezone as *mut i32).write(timezone);
            (z.daylight as *mut i32).write(daylight);
        }
    }
    /// Aquí basta con ponerla una vez.
    pub fn during<T>(_west: Option<i32>, f: impl FnOnce() -> T) -> T { f() }
}

/// Aquí la biblioteca de C es la misma para el núcleo y para QuickJS, que tiene que seguir viendo la hora del equipo: solo se
/// cambia mientras corre el núcleo.
#[cfg(not(windows))]
mod system {
    use std::ffi::{c_char, c_int, CString};
    extern "C" {
        fn setenv(name: *const c_char, value: *const c_char, overwrite: c_int) -> c_int;
        fn unsetenv(name: *const c_char) -> c_int;
        fn tzset();
    }
    pub fn set(_west: Option<i32>) {}
    pub fn during<T>(west: Option<i32>, f: impl FnOnce() -> T) -> T {
        let Some(west) = west else { return f() };
        let before = std::env::var("TZ").ok().and_then(|z| CString::new(z).ok());
        let zone = CString::new(super::posix(west)).unwrap();
        unsafe {
            setenv(c"TZ".as_ptr(), zone.as_ptr(), 1);
            tzset();
            let out = f();
            match before {
                Some(z) => { setenv(c"TZ".as_ptr(), z.as_ptr(), 1); }
                None => { unsetenv(c"TZ".as_ptr()); }
            }
            tzset();
            out
        }
    }
}
pub use system::{during, set};

/// Una zona de POSIX sin horario de verano. Como en `_timezone`, el signo positivo es hacia el oeste.
#[cfg(any(test, not(windows)))]
fn posix(west: i32) -> String {
    let s = west.abs();
    format!("SSL{}{:02}:{:02}:{:02}", if west < 0 { '-' } else { '+' }, s / 3600, s / 60 % 60, s % 60)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn la_zona_se_escribe_como_la_entiende_la_biblioteca_de_c() {
        assert_eq!(posix(-3600), "SSL-01:00:00"); // Madrid en invierno
        assert_eq!(posix(5 * 3600), "SSL+05:00:00"); // Bogotá
        assert_eq!(posix(-(5 * 3600 + 1800)), "SSL-05:30:00"); // Calcuta
        assert_eq!(posix(0), "SSL+00:00:00");
    }
}
