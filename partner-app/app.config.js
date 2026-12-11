const appConfig = require('./app.json').expo;

module.exports = {
  ...appConfig,
  android: {
    ...appConfig.android,
    ...(process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY
      ? {
          config: {
            ...appConfig.android.config,
            googleMaps: { apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY },
          },
        }
      : {}),
  },
};
