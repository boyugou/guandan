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
    pub fn now_ms() -> f64 {
        use std::sync::OnceLock;
        use std::time::Instant;
        static START: OnceLock<Instant> = OnceLock::new();
        START.get_or_init(Instant::now).elapsed().as_secs_f64() * 1000.0
    }
}

pub use source::now_ms;
