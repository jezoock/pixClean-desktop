// No console window next to the app in Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod i18n;
mod menu;
mod open_file;

use tauri::{DragDropEvent, Manager, WindowEvent};

use open_file::{SharedOpenState, MAIN_WINDOW};

fn main() {
    let mut builder = tauri::Builder::default();

    // First plugin: a second launch ("Open with" while the app runs) hands its arguments to the
    // running instance, which opens the image, then exits.
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            match open_file::image_from_args(&argv, std::path::Path::new(&cwd)) {
                Some(path) => open_file::open_path(app, &path),
                None => open_file::focus_main_window(app),
            }
        }));
    }

    let app = builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .manage(SharedOpenState::default())
        .manage(menu::Zoom::default())
        .manage(menu::MenuLanguage::default())
        .invoke_handler(tauri::generate_handler![
            open_file::frontend_ready,
            menu::set_language
        ])
        .menu(menu::build)
        .on_menu_event(menu::handle_event)
        .setup(|app| {
            // The image given on the command line ("Open with", file association).
            if let Ok(cwd) = std::env::current_dir() {
                if let Some(path) = open_file::image_from_args(std::env::args(), &cwd) {
                    open_file::open_path(app.handle(), &path);
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Files dropped on the window: the first image is opened. (The WebView does not get
            // the files of a native drop, so `<pc-editor>`'s own drop zone stays inactive.)
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                if window.label() == MAIN_WINDOW {
                    if let Some(path) = paths.iter().find(|p| open_file::is_image_path(p)) {
                        open_file::open_path(window.app_handle(), path);
                    }
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building the PixelClean application");

    app.run(|_app, _event| {
        // macOS: files opened from the Finder ("Open with", double click) arrive as events.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = _event {
            for url in urls {
                if let Ok(path) = url.to_file_path() {
                    open_file::open_path(_app, &path);
                    break;
                }
            }
        }
    });
}
