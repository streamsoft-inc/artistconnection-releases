// Can installed desktop apps find updates right now?
//
// Reads the public update feed the way an installed app does, with no
// credentials, and exits 1 if any app would fail to update:
//
//   1. asks GitHub which release is marked Latest (this is all an installed
//      app goes by; see ../update-feed.js for why that is fragile);
//   2. takes the four feed files from that release (ac-mac.yml, ac.yml,
//      pas-mac.yml, pas.yml), checks that each names the release's own version
//      and that the installer it points at can be downloaded;
//   3. compares Latest with the newest desktop release in the list of releases.
//
//   node desktop/scripts/check-update-feed.js
//   node desktop/scripts/check-update-feed.js --strict     # a newer desktop release that is not Latest also fails
//   node desktop/scripts/check-update-feed.js --base http://127.0.0.1:48765 --repo test/releases   # a stand-in, see docs
//
// It only reads. Run it after publishing a release of ANY product into the
// releases repository, and from .github/workflows/desktop-update-feed.yml.
// No dependencies, so it needs no `npm install`.
//
// A copy of this file and of ../update-feed.js runs in the releases repository
// itself, streamsoft-inc/artistconnection-releases, on every change to a
// release there (.github/workflows/update-feed.yml, files under
// .github/update-feed-check/). That copy has no electron-builder config and
// names the repository with --repo. Keep the two copies identical to these.

const fs = require('fs');
const path = require('path');

const {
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
} = require('../update-feed');

const args = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? null : args[index + 1];
}
const strict = args.includes('--strict');

// The same repository the apps are packaged with. Where there is no
// electron-builder config (the copy in the releases repository), --repo names it.
function packagedFeedConfig() {
  const builderConfigPath = path.join(__dirname, '..', 'electron-builder.artistconnection.json');
  if (!fs.existsSync(builderConfigPath)) {
    return { provider: 'github' };
  }
  return { ...JSON.parse(fs.readFileSync(builderConfigPath, 'utf8')).publish };
}

function feedFromArguments() {
  const config = packagedFeedConfig();
  const repo = option('repo');
  if (repo) {
    [config.owner, config.repo] = repo.split('/');
  }
  const base = option('base');
  if (base) {
    const url = new URL(base);
    config.protocol = url.protocol.replace(':', '');
    config.host = url.host;
  }
  return githubFeedFromConfig(config);
}

const REQUEST_TIMEOUT_MS = 30000;

async function request(url, init = {}) {
  return fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), ...init });
}

const errors = [];
const warnings = [];
const say = (line) => console.log(`[update-feed] ${line}`);

async function main() {
  const feed = feedFromArguments();
  if (!feed) {
    throw new Error('no GitHub repository to check: run it from the desktop app checkout, or name one with --repo owner/name');
  }
  const repository = `${feed.owner}/${feed.repo}`;
  say(`repository ${feed.base}/${repository}`);

  // 1. Latest, as electron-updater asks for it.
  let latestTag = null;
  const latestResponse = await request(latestReleaseUrl(feed), { headers: { Accept: 'application/json' } });
  if (latestResponse.ok) {
    try {
      latestTag = (await latestResponse.json()).tag_name || null;
    } catch (_) {
      latestTag = null;
    }
  }
  if (!latestTag) {
    errors.push(`could not find out which release is marked Latest (${latestReleaseUrl(feed)} answered ${latestResponse.status})`);
    return;
  }
  say(`release marked Latest: ${latestTag}`);

  const latestVersion = desktopVersionOfTag(latestTag);
  if (!latestVersion) {
    errors.push(
      `the release marked Latest is ${latestTag}, which is not a desktop release. No installed desktop app can update while it is.`
    );
  }

  // 2. The four feed files of that release.
  const downloadBase = releaseDownloadUrl(feed, latestTag);
  for (const { channel, platform, file } of allFeedFiles()) {
    const who = `${channel === 'ac' ? 'Artist Connection' : 'Pure Audio Streaming'} on ${platform === 'darwin' ? 'macOS' : 'Windows'}`;
    const response = await request(`${downloadBase}/${file}`);
    if (!response.ok) {
      errors.push(`${file} is missing from ${latestTag} (${response.status}): ${who} cannot update.`);
      say(`  ${file.padEnd(12)} MISSING`);
      continue;
    }
    const info = parseFlatYaml(await response.text());
    const problems = [];
    if (latestVersion && info.version !== latestTag.slice(1)) {
      problems.push(`names version ${info.version || '(none)'}, not ${latestTag.slice(1)}`);
    }
    if (!info.path) {
      problems.push('names no installer');
    } else {
      const installer = await request(`${downloadBase}/${encodeURIComponent(info.path)}`, { method: 'HEAD' });
      if (!installer.ok) {
        problems.push(`its installer ${info.path} cannot be downloaded (${installer.status})`);
      }
    }
    say(`  ${file.padEnd(12)} ${String(info.version || '?').padEnd(8)} ${info.path || ''}${problems.length ? '  PROBLEM' : ''}`);
    for (const problem of problems) {
      errors.push(`${file} in ${latestTag} ${problem}: ${who} cannot update.`);
    }
  }

  // 3. Is Latest the newest desktop release there is?
  const listResponse = await request(releasesFeedUrl(feed));
  if (!listResponse.ok) {
    warnings.push(`could not read the list of releases (${listResponse.status}), so Latest was not compared with it.`);
    return;
  }
  const newest = desktopTagsNewestFirst(releaseTagsFromAtom(await listResponse.text()))[0] || null;
  say(`newest desktop release listed: ${newest || '(none)'}`);
  if (!newest) {
    warnings.push('the list of releases names no desktop release. A new app version could not fall back to one.');
  } else if (latestVersion && compareVersions(desktopVersionOfTag(newest), latestVersion) > 0) {
    const message = `${newest} is published but ${latestTag} is marked Latest: installed apps are not offered ${newest}.`;
    (strict ? errors : warnings).push(message);
  }
  if (!latestVersion && newest) {
    say(`to repair: mark ${newest} as Latest, for example`);
    say(`  gh release edit ${newest} --repo ${repository} --latest`);
  }
}

main()
  .catch((error) => {
    errors.push(`the check itself failed: ${error && error.message ? error.message : error}`);
  })
  .then(() => {
    for (const warning of warnings) {
      say(`WARNING: ${warning}`);
    }
    for (const error of errors) {
      say(`BROKEN: ${error}`);
    }
    if (errors.length > 0) {
      say('Installed desktop apps cannot all find updates. See "The feed" in the desktop app\'s docs/desktop-update-testing.md.');
      process.exit(1);
    }
    say('OK: installed desktop apps can find updates.');
  });
