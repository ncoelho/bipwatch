/** Changes with every build: the deploy's commit in CI, or the build time locally. */
export const BUILD_VERSION = (process.env.GITHUB_SHA ?? Date.now().toString(36)).slice(0, 8);
/** The same, short enough for a link people post. The end, not the start, of a local build time is what changes. */
export const SHARE_CODE = process.env.GITHUB_SHA ? BUILD_VERSION.slice(0, 5) : BUILD_VERSION.slice(-5);
