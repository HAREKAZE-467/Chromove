// Protocol 1 requires a strictly greater SemVer to offer this maintenance build.
export const APP_VERSION='0.1.7-alpha.1';
export const PACKAGE_VERSION='0.1.6-v2';
export const RELEASE_TAG='v'+APP_VERSION;
export const displayVersion=version=>version==='0.1.7-alpha.1'?'0.1.6 v2':version;
export const DISPLAY_VERSION=displayVersion(APP_VERSION);
