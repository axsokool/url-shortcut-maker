# url-shortcut-maker

Small Electron app that creates a Windows `.url` shortcut from a name and URL.
Shortcuts are saved to the Desktop, or to a folder passed as an argument
(e.g. from a right-click context menu entry).

## Install (for Dad)

Download the latest `URL Shortcut Maker Setup x.y.z.exe` from the
[Releases page](https://github.com/axsokool/url-shortcut-maker/releases)
and run it. After that, the app updates itself: every time it opens it
checks for a newer release, downloads it in the background, and offers to
restart to install (or installs automatically on close).

## Develop

```
npm install
npm start
```

## Publish a new version

1. Bump `version` in `package.json`.
2. Commit and push.
3. Run `npm run release` with a `GH_TOKEN` environment variable set to a
   GitHub token with `repo` scope. This builds the Windows installer and
   uploads it (plus the `latest.yml` update feed) to a new GitHub Release.

Installed copies will pick the new version up on their next launch.
