//! The native menu bar and its accelerators.
//!
//! The document commands (open, save, save as, export, quit) are carried out by the frontend,
//! which owns the document (current path, unsaved changes): the menu only sends their id as a
//! `pixclean://menu` event. The window commands (full screen, zoom, developer tools, help) are
//! handled here.
//!
//! The menu is in French or English (`i18n.rs`). The frontend owns the choice (Auto / Français /
//! English, remembered in the WebView storage): it sends the language it shows and the choice with
//! `set_language`, which builds the menu again. The menu items "Langue" are carried out by the
//! frontend like the document commands.

use std::sync::Mutex;

use tauri::menu::{
    AboutMetadataBuilder, CheckMenuItemBuilder, Menu, MenuBuilder, MenuEvent, MenuItemBuilder,
    PredefinedMenuItem, SubmenuBuilder,
};
use tauri::{AppHandle, Emitter, Manager, Runtime, State};
use tauri_plugin_opener::OpenerExt;

use crate::i18n::{self, Language, Preference};
use crate::open_file::MAIN_WINDOW;

/// Event sent to the frontend with the id of a document command.
pub const MENU_EVENT: &str = "pixclean://menu";

/// Commands of the menu carried out by the frontend: the document commands of "Fichier" and the
/// language choices of "Affichage → Langue".
const FRONTEND_COMMANDS: [&str; 8] = [
    "open",
    "save",
    "save-as",
    "export",
    "quit",
    "lang-auto",
    "lang-fr",
    "lang-en",
];

const PROJECT_URL: &str = "https://github.com/jezoock/pixClean";

/// The zoom factor of the WebView (menu "Affichage").
pub struct Zoom(pub Mutex<f64>);

impl Default for Zoom {
    fn default() -> Self {
        Self(Mutex::new(1.0))
    }
}

/// The language of the menu and the choice checked in "Langue". Until the frontend has said which
/// it shows (its remembered choice), the menu follows the language of the system.
pub struct MenuLanguage(pub Mutex<(Language, Preference)>);

impl Default for MenuLanguage {
    fn default() -> Self {
        Self(Mutex::new((Language::system(), Preference::Auto)))
    }
}

const ZOOM_STEP: f64 = 0.1;
const ZOOM_MIN: f64 = 0.5;
const ZOOM_MAX: f64 = 2.0;

/// Called by the frontend with the language it shows (`fr`, `en`) and the choice of the user
/// (`auto`, `fr`, `en`): the menu is built again in that language, with that choice checked. Nothing
/// is done when both are already those of the menu, unless `refresh` is set (a click on an item
/// of "Langue" has toggled its check natively: building the menu again puts it back).
#[tauri::command]
pub fn set_language(
    app: AppHandle,
    state: State<'_, MenuLanguage>,
    language: String,
    preference: String,
    refresh: Option<bool>,
) -> Result<(), String> {
    let language = Language::from_tag(&language)
        .filter(|known| known.code() == language)
        .ok_or_else(|| format!("unknown language: {language}"))?;
    let preference =
        Preference::parse(&preference).ok_or_else(|| format!("unknown choice: {preference}"))?;
    {
        let mut current = state
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if *current == (language, preference) && !refresh.unwrap_or(false) {
            return Ok(());
        }
        *current = (language, preference);
    }

    let menu = build(&app).map_err(|error| error.to_string())?;
    app.set_menu(menu).map_err(|error| error.to_string())?;
    Ok(())
}

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let (language, preference) = *app
        .state::<MenuLanguage>()
        .0
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let text = i18n::strings(language);

    let package = app.package_info();
    let about = AboutMetadataBuilder::new()
        .name(Some(package.name.clone()))
        .version(Some(package.version.to_string()))
        .website(Some(PROJECT_URL))
        .website_label(Some(text.website_label))
        .comments(Some(text.about_comments))
        .build();

    let quit = MenuItemBuilder::with_id("quit", text.quit);
    // Ctrl+Q is the usual shortcut on Linux and Cmd+Q on macOS; Windows uses Alt+F4.
    #[cfg(not(windows))]
    let quit = quit.accelerator("CmdOrCtrl+Q");
    let quit = quit.build(app)?;

    let file = SubmenuBuilder::new(app, text.file)
        .item(
            &MenuItemBuilder::with_id("open", text.open)
                .accelerator("CmdOrCtrl+O")
                .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id("save", text.save)
                .accelerator("CmdOrCtrl+S")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("save-as", text.save_as)
                .accelerator("CmdOrCtrl+Shift+S")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("export", text.export)
                .accelerator("CmdOrCtrl+E")
                .build(app)?,
        );
    #[cfg(target_os = "macos")]
    let file = file.separator().item(&PredefinedMenuItem::close_window(
        app,
        Some(text.close_window),
    )?);
    #[cfg(not(target_os = "macos"))]
    let file = file.separator().item(&quit);
    let file = file.build()?;

    let language_menu = SubmenuBuilder::new(app, text.language)
        .item(
            &CheckMenuItemBuilder::with_id("lang-auto", text.language_auto)
                .checked(preference == Preference::Auto)
                .build(app)?,
        )
        .separator()
        .item(
            &CheckMenuItemBuilder::with_id("lang-fr", text.language_fr)
                .checked(preference == Preference::Language(Language::Fr))
                .build(app)?,
        )
        .item(
            &CheckMenuItemBuilder::with_id("lang-en", text.language_en)
                .checked(preference == Preference::Language(Language::En))
                .build(app)?,
        )
        .build()?;

    let view = SubmenuBuilder::new(app, text.view)
        .item(
            &MenuItemBuilder::with_id("zoom-in", text.zoom_in)
                .accelerator("CmdOrCtrl+=")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("zoom-out", text.zoom_out)
                .accelerator("CmdOrCtrl+-")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("zoom-reset", text.zoom_reset)
                .accelerator("CmdOrCtrl+0")
                .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id("fullscreen", text.fullscreen)
                .accelerator(if cfg!(target_os = "macos") {
                    "Ctrl+Cmd+F"
                } else {
                    "F11"
                })
                .build(app)?,
        )
        .separator()
        .item(&language_menu);
    #[cfg(debug_assertions)]
    let view = view.separator().item(
        &MenuItemBuilder::with_id("devtools", text.devtools)
            .accelerator(if cfg!(target_os = "macos") {
                "Alt+Cmd+I"
            } else {
                "Ctrl+Shift+I"
            })
            .build(app)?,
    );
    let view = view.build()?;

    let help = SubmenuBuilder::new(app, text.help)
        .item(&MenuItemBuilder::with_id("help-site", text.help_site).build(app)?);
    #[cfg(not(target_os = "macos"))]
    let help = help.separator().item(&PredefinedMenuItem::about(
        app,
        Some(text.about),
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
                Some(text.about),
                Some(about),
            )?)
            .separator()
            .item(&PredefinedMenuItem::services(app, Some(text.services))?)
            .separator()
            .item(&PredefinedMenuItem::hide(app, Some(text.hide))?)
            .item(&PredefinedMenuItem::hide_others(
                app,
                Some(text.hide_others),
            )?)
            .item(&PredefinedMenuItem::show_all(app, Some(text.show_all))?)
            .separator()
            .item(&quit)
            .build()?;
        let edit = SubmenuBuilder::new(app, text.edit)
            .item(&PredefinedMenuItem::undo(app, Some(text.undo))?)
            .item(&PredefinedMenuItem::redo(app, Some(text.redo))?)
            .separator()
            .item(&PredefinedMenuItem::cut(app, Some(text.cut))?)
            .item(&PredefinedMenuItem::copy(app, Some(text.copy))?)
            .item(&PredefinedMenuItem::paste(app, Some(text.paste))?)
            .item(&PredefinedMenuItem::select_all(app, Some(text.select_all))?)
            .build()?;
        let window = SubmenuBuilder::new(app, text.window)
            .item(&PredefinedMenuItem::minimize(app, Some(text.minimize))?)
            .item(&PredefinedMenuItem::maximize(app, Some(text.maximize))?)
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
