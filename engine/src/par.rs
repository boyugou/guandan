//! Work in equal parts on several threads; in the browser, which has none for us, one part after the other.

pub fn chunks<T: Sync, R: Send>(items: &[T], threads: usize, work: impl Fn(&[T]) -> Vec<R> + Sync) -> Vec<R> {
    if items.is_empty() {
        return vec![];
    }
    let size = items.len().div_ceil(threads.max(1));
    if size == items.len() || cfg!(target_arch = "wasm32") {
        return work(items);
    }
    std::thread::scope(|scope| {
        let parts: Vec<_> = items.chunks(size).map(|part| scope.spawn(|| work(part))).collect();
        parts.into_iter().flat_map(|p| p.join().expect("a worker failed")).collect()
    })
}
