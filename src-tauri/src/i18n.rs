//! The languages of the native menus (French and English), like the rest of the application.
//!
//! The choice (Auto / Français / English) is remembered by the frontend, which sends it with the
//! `set_language` command (`menu.rs`) when it starts and each time it changes. Until then the menus
//! are in the language of the system.

/// A language the application is translated in. English is the fallback of any other language.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Language {
    Fr,
    En,
}

/// What the user chose: a language, or to follow the language of the system.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Preference {
    Auto,
    Language(Language),
}

impl Language {
    /// The language of a locale tag (`fr`, `fr-CA`, `fr_FR.UTF-8`, `en_GB`…), if it is one the
    /// application is translated in.
    pub fn from_tag(tag: &str) -> Option<Self> {
        let base = tag
            .split(['-', '_', '.', '@'])
            .next()
            .unwrap_or_default()
            .to_ascii_lowercase();
        match base.as_str() {
            "fr" => Some(Self::Fr),
            "en" => Some(Self::En),
            _ => None,
        }
    }

    /// The first language of `tags` the application is translated in, else English.
    pub fn resolve<I, S>(tags: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: AsRef<str>,
    {
        tags.into_iter()
            .find_map(|tag| Self::from_tag(tag.as_ref()))
            .unwrap_or(Self::En)
    }

    /// The language of the operating system.
    pub fn system() -> Self {
        Self::resolve(sys_locale::get_locales())
    }

    /// The code the frontend uses (`fr`, `en`).
    pub fn code(self) -> &'static str {
        match self {
            Self::Fr => "fr",
            Self::En => "en",
        }
    }
}

impl Preference {
    /// Reads the code the frontend sends: `auto`, `fr` or `en`.
    pub fn parse(code: &str) -> Option<Self> {
        match code {
            "auto" => Some(Self::Auto),
            other => Language::from_tag(other)
                .filter(|language| language.code() == other)
                .map(Self::Language),
        }
    }
}

/// The texts of the native menus in one language.
pub struct Strings {
    pub file: &'static str,
    pub open: &'static str,
    pub save: &'static str,
    pub save_as: &'static str,
    pub export: &'static str,
    pub quit: &'static str,
    pub view: &'static str,
    pub zoom_in: &'static str,
    pub zoom_out: &'static str,
    pub zoom_reset: &'static str,
    pub fullscreen: &'static str,
    pub devtools: &'static str,
    pub language: &'static str,
    pub language_auto: &'static str,
    pub language_fr: &'static str,
    pub language_en: &'static str,
    pub help: &'static str,
    pub help_site: &'static str,
    pub about: &'static str,
    pub about_comments: &'static str,
    pub website_label: &'static str,
    // The items below only exist in the macOS menu bar.
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub close_window: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub services: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub hide: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub hide_others: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub show_all: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub edit: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub undo: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub redo: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub cut: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub copy: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub paste: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub select_all: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub window: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub minimize: &'static str,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub maximize: &'static str,
}

const FR: Strings = Strings {
    file: "Fichier",
    open: "Ouvrir une image…",
    save: "Enregistrer",
    save_as: "Enregistrer sous…",
    export: "Aperçu & Export PNG…",
    quit: "Quitter",
    view: "Affichage",
    zoom_in: "Zoom avant",
    zoom_out: "Zoom arrière",
    zoom_reset: "Taille réelle",
    fullscreen: "Plein écran",
    devtools: "Outils de développement",
    language: "Langue",
    language_auto: "Automatique (langue du système)",
    language_fr: "Français",
    language_en: "English",
    help: "Aide",
    help_site: "PixelClean sur GitHub",
    about: "À propos de PixelClean",
    about_comments: "Nettoyage de pixel art : grille, anti-mixels et palette.",
    website_label: "PixelClean sur GitHub",
    close_window: "Fermer la fenêtre",
    services: "Services",
    hide: "Masquer PixelClean",
    hide_others: "Masquer les autres",
    show_all: "Tout afficher",
    edit: "Édition",
    undo: "Annuler",
    redo: "Rétablir",
    cut: "Couper",
    copy: "Copier",
    paste: "Coller",
    select_all: "Tout sélectionner",
    window: "Fenêtre",
    minimize: "Réduire",
    maximize: "Agrandir",
};

const EN: Strings = Strings {
    file: "File",
    open: "Open Image…",
    save: "Save",
    save_as: "Save As…",
    export: "Preview & Export PNG…",
    quit: "Quit",
    view: "View",
    zoom_in: "Zoom In",
    zoom_out: "Zoom Out",
    zoom_reset: "Actual Size",
    fullscreen: "Full Screen",
    devtools: "Developer Tools",
    language: "Language",
    language_auto: "Automatic (system language)",
    language_fr: "Français",
    language_en: "English",
    help: "Help",
    help_site: "PixelClean on GitHub",
    about: "About PixelClean",
    about_comments: "Pixel art cleaning: grid, anti-mixel sampling and palette.",
    website_label: "PixelClean on GitHub",
    close_window: "Close Window",
    services: "Services",
    hide: "Hide PixelClean",
    hide_others: "Hide Others",
    show_all: "Show All",
    edit: "Edit",
    undo: "Undo",
    redo: "Redo",
    cut: "Cut",
    copy: "Copy",
    paste: "Paste",
    select_all: "Select All",
    window: "Window",
    minimize: "Minimize",
    maximize: "Zoom",
};

/// The menu texts of `language`.
pub fn strings(language: Language) -> &'static Strings {
    match language {
        Language::Fr => &FR,
        Language::En => &EN,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_language_of_a_locale_tag() {
        assert_eq!(Language::from_tag("fr"), Some(Language::Fr));
        assert_eq!(Language::from_tag("fr-CA"), Some(Language::Fr));
        assert_eq!(Language::from_tag("fr_FR.UTF-8"), Some(Language::Fr));
        assert_eq!(Language::from_tag("EN-gb"), Some(Language::En));
        assert_eq!(Language::from_tag("en_US@posix"), Some(Language::En));
        assert_eq!(Language::from_tag("de-DE"), None);
        assert_eq!(Language::from_tag(""), None);
    }

    #[test]
    fn takes_the_first_known_language_else_english() {
        assert_eq!(Language::resolve(["de-DE", "fr-FR", "en-US"]), Language::Fr);
        assert_eq!(Language::resolve(["en-US", "fr-FR"]), Language::En);
        assert_eq!(Language::resolve(["de", "ja"]), Language::En);
        assert_eq!(Language::resolve(Vec::<String>::new()), Language::En);
    }

    #[test]
    fn parses_the_preference_of_the_frontend() {
        assert_eq!(Preference::parse("auto"), Some(Preference::Auto));
        assert_eq!(
            Preference::parse("fr"),
            Some(Preference::Language(Language::Fr))
        );
        assert_eq!(
            Preference::parse("en"),
            Some(Preference::Language(Language::En))
        );
        assert_eq!(Preference::parse("fr-CA"), None);
        assert_eq!(Preference::parse("de"), None);
    }

    #[test]
    fn both_languages_translate_every_text() {
        let (fr, en) = (strings(Language::Fr), strings(Language::En));
        for (name, french, english) in [
            ("file", fr.file, en.file),
            ("open", fr.open, en.open),
            ("save", fr.save, en.save),
            ("save_as", fr.save_as, en.save_as),
            ("export", fr.export, en.export),
            ("quit", fr.quit, en.quit),
            ("view", fr.view, en.view),
            ("zoom_in", fr.zoom_in, en.zoom_in),
            ("zoom_out", fr.zoom_out, en.zoom_out),
            ("zoom_reset", fr.zoom_reset, en.zoom_reset),
            ("fullscreen", fr.fullscreen, en.fullscreen),
            ("devtools", fr.devtools, en.devtools),
            ("language", fr.language, en.language),
            ("language_auto", fr.language_auto, en.language_auto),
            ("help", fr.help, en.help),
            ("help_site", fr.help_site, en.help_site),
            ("about", fr.about, en.about),
            ("about_comments", fr.about_comments, en.about_comments),
            ("website_label", fr.website_label, en.website_label),
            ("close_window", fr.close_window, en.close_window),
            ("hide", fr.hide, en.hide),
            ("hide_others", fr.hide_others, en.hide_others),
            ("show_all", fr.show_all, en.show_all),
            ("edit", fr.edit, en.edit),
            ("undo", fr.undo, en.undo),
            ("redo", fr.redo, en.redo),
            ("cut", fr.cut, en.cut),
            ("copy", fr.copy, en.copy),
            ("paste", fr.paste, en.paste),
            ("select_all", fr.select_all, en.select_all),
            ("window", fr.window, en.window),
            ("minimize", fr.minimize, en.minimize),
        ] {
            assert!(!french.is_empty() && !english.is_empty(), "{name} is empty");
            assert_ne!(french, english, "{name} is not translated");
        }
    }
}
