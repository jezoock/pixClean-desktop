fn main() {
    // The application's own commands get permissions (`allow-<command>`) like the plugins'
    // commands, so that the capability file lists every command the WebView may call.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&["frontend_ready", "set_language"]),
    ))
    .expect("failed to run tauri-build");
}
