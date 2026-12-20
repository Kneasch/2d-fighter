/// The desktop app is a native window that shows the web build in `dist/`.
/// Add Tauri plugins here if the game ever needs native features (save files, Steam, etc.).
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running the 2D Fighter desktop app");
}
