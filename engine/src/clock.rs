//! Time for thinking. A search looks at the clock between two worlds and makes do with those it has finished.

#[cfg(target_arch = "wasm32")]
mod source {
    #[link(wasm_import_module = "env")]
    extern "C" {
        /// Milliseconds from any fixed moment; the page gives `performance.now`.
        fn now() -> f64;
    }
    pub fn now_ms() -> f64 {
        unsafe { now() }
    }
}

#[cfg(not(target_arch = "wasm32"))]
mod source {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::OnceLock;
    use std::time::Instant;

    static BUSY: AtomicBool = AtomicBool::new(false);

    /// From now on `now_ms` counts only the time the calling thread has really worked, so that what a player with little
    /// time is worth can be measured on a machine that does other things as well. Only for searches of one thread.
    #[cfg(unix)]
    pub fn count_work() {
        BUSY.store(true, Ordering::Relaxed);
    }

    #[cfg(unix)]
    fn worked() -> f64 {
        #[repr(C)]
        struct Time {
            seconds: i64,
            nanos: i64,
        }
        extern "C" {
            fn clock_gettime(clock: i32, to: *mut Time) -> i32;
        }
        let thread = if cfg!(target_vendor = "apple") { 16 } else { 3 };
        let mut t = Time { seconds: 0, nanos: 0 };
        unsafe { clock_gettime(thread, &mut t) };
        t.seconds as f64 * 1e3 + t.nanos as f64 / 1e6
    }

    pub fn now_ms() -> f64 {
        #[cfg(unix)]
        if BUSY.load(Ordering::Relaxed) {
            return worked();
        }
        static START: OnceLock<Instant> = OnceLock::new();
        START.get_or_init(Instant::now).elapsed().as_secs_f64() * 1000.0
    }
}

pub use source::*;
