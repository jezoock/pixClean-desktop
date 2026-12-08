//! Images handed to the application by the operating system: a command-line argument ("Open
//! with", file association), a second launch while the app is running, a file dropped on the
//! window, or (macOS) an `Opened` event.
//!
//! The WebView reads files with the `fs` plugin, whose static scope is empty: each path that the
//! user really chose is added at runtime, one file at a time, to the `fs` scope (the `dialog`
//! plugin does the same for the files picked in its dialogs). The path is then sent to the
//! frontend, which reads the bytes and gives them to `<pc-editor>`.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, Runtime, State};
use tauri_plugin_fs::FsExt;

/// Label of the only window.
pub const MAIN_WINDOW: &str = "main";

/// Event sent to the frontend with the path of an image to open.
pub const OPEN_FILE_EVENT: &str = "pixclean://open-file";

/// Extensions of the images PixelClean can open (the formats the WebView decodes everywhere).
const IMAGE_EXTENSIONS: [&str; 4] = ["png", "jpg", "jpeg", "webp"];

/// A path waiting for the frontend: the OS may hand a file over before the page has loaded.
#[derive(Default)]
pub struct OpenState {
    ready: bool,
    pending: Option<String>,
}

pub type SharedOpenState = Mutex<OpenState>;

/// Whether `path` names an image file PixelClean opens (by its extension).
pub fn is_image_path(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| {
            IMAGE_EXTENSIONS
                .iter()
                .any(|known| ext.eq_ignore_ascii_case(known))
        })
        .unwrap_or(false)
}

/// The first image path among command-line arguments (the program itself excluded), resolved
/// against `cwd` when it is relative. Options (`-x`, `--flag`) are skipped.
pub fn image_from_args<I, S>(args: I, cwd: &Path) -> Option<PathBuf>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    args.into_iter().skip(1).find_map(|arg| {
        let arg = arg.as_ref();
        if arg.is_empty() || arg.starts_with('-') {
            return None;
        }
        let path = Path::new(arg);
        if !is_image_path(path) {
            return None;
        }
        Some(if path.is_absolute() {
            path.to_path_buf()
        } else {
            cwd.join(path)
        })
    })
}

/// Lets the WebView read (and save back to) this one file, then hands it to the frontend, or
/// keeps it until the frontend is ready. Anything that is not an existing image file is ignored.
pub fn open_path<R: Runtime>(app: &AppHandle<R>, path: &Path) {
    if !is_image_path(path) || !path.is_file() {
        return;
    }
    let Some(path_str) = path.to_str().map(str::to_owned) else {
        return;
    };

    let scope = app.fs_scope();
    if scope.allow_file(path).is_err() {
        return;
    }
    // The fs plugin checks the path with its symlinks resolved: allow that one too.
    if let Ok(real) = std::fs::canonicalize(path) {
        let _ = scope.allow_file(real);
    }

    let state = app.state::<SharedOpenState>();
    let mut state = state
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if state.ready {
        drop(state);
        let _ = app.emit_to(MAIN_WINDOW, OPEN_FILE_EVENT, path_str);
        focus_main_window(app);
    } else {
        state.pending = Some(path_str);
    }
}

/// Brings the main window to the front (a second launch, a file handed over by the OS).
pub fn focus_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Called once by the frontend when its listeners are in place: returns the image the app was
/// launched with (if any); later ones arrive as `pixclean://open-file` events.
#[tauri::command]
pub fn frontend_ready(state: State<'_, SharedOpenState>) -> Option<String> {
    let mut state = state
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    state.ready = true;
    state.pending.take()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognises_image_extensions_case_insensitively() {
        assert!(is_image_path(Path::new("sprite.png")));
        assert!(is_image_path(Path::new("photo.JPEG")));
        assert!(is_image_path(Path::new("a/b/c.WebP")));
        assert!(!is_image_path(Path::new("notes.txt")));
        assert!(!is_image_path(Path::new("png")));
    }

    #[test]
    fn finds_the_first_image_argument() {
        let cwd = Path::new("/home/user");
        let args = [
            "pixclean",
            "--verbose",
            "readme.md",
            "art/sprite.png",
            "b.png",
        ];
        assert_eq!(
            image_from_args(args, cwd),
            Some(PathBuf::from("/home/user/art/sprite.png"))
        );
        assert_eq!(image_from_args(["pixclean"], cwd), None);
        assert_eq!(
            image_from_args(["sprite.png"], cwd),
            None,
            "argv[0] is the program"
        );
    }
}
