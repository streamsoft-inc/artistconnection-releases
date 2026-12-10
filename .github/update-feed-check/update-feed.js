// Where desktop updates are published, and how to find one without relying on
// GitHub's "Latest" flag.
//
// Updates live on GitHub Releases, in a repository that also holds the Android
// and Fire TV releases. The updater asks that repository for the release marked
// Latest and takes this app's feed file (ac-mac.yml, ac.yml, pas-mac.yml,
// pas.yml) from it. So one Android release published as Latest, or a desktop
// release that holds only one platform's files, leaves installed desktop apps
// with "Cannot find ac-mac.yml in the latest release artifacts" and no way to
// update.
//
// Nothing here changes that first step: a version that is already installed has
// it built in, and it has to keep working. This module only knows how to look
// for the newest desktop release directly, for
//   - the app, as a fallback when the Latest release has no feed file for it
//     (main.js), and
//   - the feed check (scripts/check-update-feed.js), which reads the feed the
//     way an installed app does and says whether updates can be found.
//
// No dependencies and no Electron: the check runs in CI without an install, and
// the parsing is tested in update-feed.test.js. The releases repository runs a
// copy of this file and of the check (see scripts/check-update-feed.js); keep
// that copy identical to this one.

// electron-builder tags a desktop release "v" + the app version. The Android
// releases in the same repository are GOOGLE_<version> and FIRETV_<version>.
const DESKTOP_TAG = /^v(\d+)\.(\d+)\.(\d+)$/;

const FLAVOR_CHANNELS = ['ac', 'pas'];

// The feed file a channel uses on each platform, as electron-updater names it.
function feedFileName(channel, platform) {
  return platform === 'darwin' ? `${channel}-mac.yml` : `${channel}.yml`;
}

function allFeedFiles() {
  const files = [];
  for (const channel of FLAVOR_CHANNELS) {
    files.push({ channel, platform: 'darwin', file: feedFileName(channel, 'darwin') });
    files.push({ channel, platform: 'win32', file: feedFileName(channel, 'win32') });
  }
  return files;
}

// app-update.yml and the feed files are flat "key: value" lists as far as this
// module needs them; a full YAML parser would be a dependency for four lines.
function parseFlatYaml(text) {
  const result = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const match = /^([A-Za-z][\w-]*):\s*(.*?)\s*$/.exec(line);
    if (match && match[2] !== '') {
      result[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  return result;
}

// The packaged feed, if it is a GitHub one. A build made to look for updates
// somewhere else (a test build with a local feed) gets null, and no fallback.
function githubFeedFromConfig(config) {
  if (!config || config.provider !== 'github' || !config.owner || !config.repo) {
    return null;
  }
  const host = config.host || 'github.com';
  const protocol = config.protocol || 'https';
  return { owner: config.owner, repo: config.repo, host, base: `${protocol}://${host}` };
}

function releasesFeedUrl(feed) {
  return `${feed.base}/${feed.owner}/${feed.repo}/releases.atom`;
}

// Where the release marked Latest is asked for. github.com answers a redirect
// to the release, as JSON when asked for JSON; any other host is a GitHub
// Enterprise server and has the API under /api/v3. Both are what
// electron-updater itself requests.
function latestReleaseUrl(feed) {
  if (feed.host === 'github.com') {
    return `${feed.base}/${feed.owner}/${feed.repo}/releases/latest`;
  }
  return `${feed.base}/api/v3/repos/${feed.owner}/${feed.repo}/releases/latest`;
}

function releaseDownloadUrl(feed, tag) {
  return `${feed.base}/${feed.owner}/${feed.repo}/releases/download/${encodeURIComponent(tag)}`;
}

// The tags named by a releases.atom document, in the order it lists them.
function releaseTagsFromAtom(xml) {
  const tags = [];
  const pattern = /<link\b[^>]*\bhref="[^"]*\/releases\/tag\/([^"/]+)"/g;
  let match = pattern.exec(String(xml || ''));
  while (match) {
    const tag = decodeURIComponent(match[1]);
    if (!tags.includes(tag)) {
      tags.push(tag);
    }
    match = pattern.exec(String(xml || ''));
  }
  return tags;
}

function desktopVersionOfTag(tag) {
  const match = DESKTOP_TAG.exec(String(tag || ''));
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

function compareVersions(a, b) {
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) {
      return a[index] - b[index];
    }
  }
  return 0;
}

// The desktop releases among the given tags, newest version first. The order
// the feed lists them in is not relied on.
function desktopTagsNewestFirst(tags) {
  return tags
    .filter((tag) => desktopVersionOfTag(tag))
    .sort((a, b) => compareVersions(desktopVersionOfTag(b), desktopVersionOfTag(a)));
}

module.exports = {
  FLAVOR_CHANNELS,
  feedFileName,
  allFeedFiles,
  parseFlatYaml,
  githubFeedFromConfig,
  releasesFeedUrl,
  latestReleaseUrl,
  releaseDownloadUrl,
  releaseTagsFromAtom,
  desktopVersionOfTag,
  compareVersions,
  desktopTagsNewestFirst,
};
