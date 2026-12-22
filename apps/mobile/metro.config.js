const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const config = getDefaultConfig(__dirname);

// @kmo/shared is also used by the websites, which have their own copy of
// React. The app must only ever load one copy: its own.
const SINGLE = /^(react|react-dom|react-native|@supabase\/supabase-js)(\/|$)/;
const appEntry = path.join(__dirname, "package.json");
config.resolver.resolveRequest = (context, name, platform) =>
  context.resolveRequest(SINGLE.test(name) ? { ...context, originModulePath: appEntry } : context, name, platform);

module.exports = config;
