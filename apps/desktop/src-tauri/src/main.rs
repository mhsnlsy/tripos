// TripOS for macOS: one window showing the live TripOS app, so it is always the latest version.
// Pages of TripOS (and its sign-in service) stay in the window; any other link opens in the default browser.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{WebviewUrl, WebviewWindowBuilder};

const HOME: &str = "https://tripos.muhsinulusoy.dev/";

fn stays_in_app(url: &tauri::Url) -> bool {
    match url.scheme() {
        "http" | "https" => matches!(url.host_str(), Some(h) if h == "tripos.muhsinulusoy.dev" || h.ends_with(".supabase.co")),
        // about:blank, blob: downloads and the like belong to the page itself.
        _ => true,
    }
}

fn open_in_browser(url: &tauri::Url) {
    #[cfg(target_os = "macos")]
    let _ = std::process::Command::new("open").arg(url.as_str()).spawn();
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(HOME.parse()?))
                .title("TripOS")
                .inner_size(1240.0, 820.0)
                .min_inner_size(720.0, 560.0)
                .on_navigation(|url| {
                    if stays_in_app(url) {
                        true
                    } else {
                        open_in_browser(url);
                        false
                    }
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("TripOS failed to start");
}
