//! The native menu bar and its accelerators.
//!
//! The document commands (open, save, save as, export, quit) are carried out by the frontend,
//! which owns the document (current path, unsaved changes): the menu only sends their id as a
//! `pixclean://menu` event. The window commands (full screen, zoom, developer tools, help) are
//! handled here.

use std::sync::Mutex;

use tauri::menu::{
    AboutMetadataBuilder, Menu, MenuBuilder, MenuEvent, MenuItemBuilder, PredefinedMenuItem,
    SubmenuBuilder,
};
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_opener::OpenerExt;

use crate::open_file::MAIN_WINDOW;

/// Event sent to the frontend with the id of a document command.
pub const MENU_EVENT: &str = "pixclean://menu";

/// Commands of the "Fichier" menu, carried out by the frontend.
const FRONTEND_COMMANDS: [&str; 5] = ["open", "save", "save-as", "export", "quit"];

const PROJECT_URL: &str = "https://github.com/jezoock/pixClean";

/// The zoom factor of the WebView (menu "Affichage").
pub struct Zoom(pub Mutex<f64>);

impl Default for Zoom {
    fn default() -> Self {
        Self(Mutex::new(1.0))
    }
}

const ZOOM_STEP: f64 = 0.1;
const ZOOM_MIN: f64 = 0.5;
const ZOOM_MAX: f64 = 2.0;

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let package = app.package_info();
    let about = AboutMetadataBuilder::new()
        .name(Some(package.name.clone()))
        .version(Some(package.version.to_string()))
        .website(Some(PROJECT_URL))
        .website_label(Some("PixelClean sur GitHub"))
        .comments(Some(
            "Nettoyage de pixel art : grille, anti-mixels et palette.",
        ))
        .build();

    let quit = MenuItemBuilder::with_id("quit", "Quitter");
    // Ctrl+Q is the usual shortcut on Linux and Cmd+Q on macOS; Windows uses Alt+F4.
    #[cfg(not(windows))]
    let quit = quit.accelerator("CmdOrCtrl+Q");
    let quit = quit.build(app)?;

    let file = SubmenuBuilder::new(app, "Fichier")
        .item(
            &MenuItemBuilder::with_id("open", "Ouvrir une image…")
                .accelerator("CmdOrCtrl+O")
                .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id("save", "Enregistrer")
                .accelerator("CmdOrCtrl+S")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("save-as", "Enregistrer sous…")
                .accelerator("CmdOrCtrl+Shift+S")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("export", "Aperçu & Export PNG…")
                .accelerator("CmdOrCtrl+E")
                .build(app)?,
        );
    #[cfg(target_os = "macos")]
    let file = file.separator().item(&PredefinedMenuItem::close_window(
        app,
        Some("Fermer la fenêtre"),
    )?);
    #[cfg(not(target_os = "macos"))]
    let file = file.separator().item(&quit);
    let file = file.build()?;

    let view = SubmenuBuilder::new(app, "Affichage")
        .item(
            &MenuItemBuilder::with_id("zoom-in", "Zoom avant")
                .accelerator("CmdOrCtrl+=")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("zoom-out", "Zoom arrière")
                .accelerator("CmdOrCtrl+-")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("zoom-reset", "Taille réelle")
                .accelerator("CmdOrCtrl+0")
                .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id("fullscreen", "Plein écran")
                .accelerator(if cfg!(target_os = "macos") {
                    "Ctrl+Cmd+F"
                } else {
                    "F11"
                })
                .build(app)?,
        );
    #[cfg(debug_assertions)]
    let view = view.separator().item(
        &MenuItemBuilder::with_id("devtools", "Outils de développement")
            .accelerator(if cfg!(target_os = "macos") {
                "Alt+Cmd+I"
            } else {
                "Ctrl+Shift+I"
            })
            .build(app)?,
    );
    let view = view.build()?;

    let help = SubmenuBuilder::new(app, "Aide")
        .item(&MenuItemBuilder::with_id("help-site", "PixelClean sur GitHub").build(app)?);
    #[cfg(not(target_os = "macos"))]
    let help = help.separator().item(&PredefinedMenuItem::about(
        app,
        Some("À propos de PixelClean"),
        Some(about.clone()),
    )?);
    let help = help.build()?;

    let menu = MenuBuilder::new(app);

    // macOS: the first submenu is the application menu, and an "Édition" menu is required for
    // the clipboard shortcuts of the WebView's text fields. On Windows and Linux the WebView
    // handles Ctrl+C/V/X/A/Z itself (and `<pc-editor>` its own undo/redo): no menu items, so
    // that no accelerator steals those keys from it.
    #[cfg(target_os = "macos")]
    let menu = {
        let app_menu = SubmenuBuilder::new(app, package.name.clone())
            .item(&PredefinedMenuItem::about(
                app,
                Some("À propos de PixelClean"),
                Some(about),
            )?)
            .separator()
            .item(&PredefinedMenuItem::services(app, Some("Services"))?)
            .separator()
            .item(&PredefinedMenuItem::hide(app, Some("Masquer PixelClean"))?)
            .item(&PredefinedMenuItem::hide_others(
                app,
                Some("Masquer les autres"),
            )?)
            .item(&PredefinedMenuItem::show_all(app, Some("Tout afficher"))?)
            .separator()
            .item(&quit)
            .build()?;
        let edit = SubmenuBuilder::new(app, "Édition")
            .item(&PredefinedMenuItem::undo(app, Some("Annuler"))?)
            .item(&PredefinedMenuItem::redo(app, Some("Rétablir"))?)
            .separator()
            .item(&PredefinedMenuItem::cut(app, Some("Couper"))?)
            .item(&PredefinedMenuItem::copy(app, Some("Copier"))?)
            .item(&PredefinedMenuItem::paste(app, Some("Coller"))?)
            .item(&PredefinedMenuItem::select_all(
                app,
                Some("Tout sélectionner"),
            )?)
            .build()?;
        let window = SubmenuBuilder::new(app, "Fenêtre")
            .item(&PredefinedMenuItem::minimize(app, Some("Réduire"))?)
            .item(&PredefinedMenuItem::maximize(app, Some("Agrandir"))?)
            .build()?;
        menu.item(&app_menu)
            .item(&file)
            .item(&edit)
            .item(&view)
            .item(&window)
            .item(&help)
    };
    #[cfg(not(target_os = "macos"))]
    let menu = {
        let _ = about;
        menu.item(&file).item(&view).item(&help)
    };

    menu.build()
}

pub fn handle_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    let id = event.id().as_ref();
    if FRONTEND_COMMANDS.contains(&id) {
        let _ = app.emit_to(MAIN_WINDOW, MENU_EVENT, id);
        return;
    }

    let Some(window) = app.get_webview_window(MAIN_WINDOW) else {
        return;
    };
    match id {
        "zoom-in" | "zoom-out" | "zoom-reset" => {
            let zoom = app.state::<Zoom>();
            let mut factor = zoom
                .0
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            *factor = match id {
                "zoom-in" => (*factor + ZOOM_STEP).min(ZOOM_MAX),
                "zoom-out" => (*factor - ZOOM_STEP).max(ZOOM_MIN),
                _ => 1.0,
            };
            let _ = window.set_zoom(*factor);
        }
        "fullscreen" => {
            let fullscreen = window.is_fullscreen().unwrap_or(false);
            let _ = window.set_fullscreen(!fullscreen);
        }
        #[cfg(debug_assertions)]
        "devtools" => window.open_devtools(),
        "help-site" => {
            let _ = app.opener().open_url(PROJECT_URL, None::<&str>);
        }
        _ => {}
    }
}
