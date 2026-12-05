// tokapp://google?code=… comes back from Google sign-in in the phone's browser. The sign-in code
// itself reaches the site through WebBrowser.openAuthSessionAsync, so the router just stays home
// instead of showing a "page not found" screen for the link.
export function redirectSystemPath({ path }) {
  try {
    if (/^(tokapp:\/\/)?\/?google/.test(path)) return '/';
  } catch { /* fall through */ }
  return path;
}
