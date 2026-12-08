const { AndroidConfig, withAndroidStyles } = require("@expo/config-plugins");

/**
 * Sets the app theme's window background to the splash colour. Android shows the
 * window background between the system splash and the first Skia frame; without
 * this it falls back to the DayNight default (grey), while iOS keeps the black
 * launch storyboard. Applied at prebuild so the generated styles.xml matches.
 */
module.exports = function withAndroidSplashWindowBackground(config) {
  return withAndroidStyles(config, (cfg) => {
    cfg.modResults = AndroidConfig.Styles.assignStylesValue(cfg.modResults, {
      add: true,
      name: "android:windowBackground",
      value: "@color/splashscreen_background",
      parent: { name: "AppTheme", parent: "Theme.AppCompat.DayNight.NoActionBar" },
    });
    return cfg;
  });
};
