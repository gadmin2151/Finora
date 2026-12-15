/** Session device names are display hints derived from the user agent. */
export function sessionDevice(agent: string) {
  if (/^Finora-Android\//i.test(agent)) return "Finora · Android";
  const browser = [
    [/\b(?:Edg|EdgA|EdgiOS)\//, "Edge"],
    [/\b(?:OPR|OPiOS)\//, "Opera"],
    [/\bSamsungBrowser\//, "Samsung Internet"],
    [/\b(?:Firefox|FxiOS)\//, "Firefox"],
    [/\b(?:Chrome|Chromium|CriOS)\//, "Chrome"],
    [/\bSafari\//, "Safari"],
  ] as const;
  const platforms = [
    [/iPad/, "iPad"],
    [/iPhone|iPod/, "iPhone"],
    [/Android/, "Android"],
    [/Windows/, "Windows"],
    [/CrOS/, "ChromeOS"],
    [/Macintosh|Mac OS X/, "macOS"],
    [/Linux/, "Linux"],
  ] as const;
  return [
    browser.find(([pattern]) => pattern.test(agent))?.[1],
    platforms.find(([pattern]) => pattern.test(agent))?.[1],
  ]
    .filter(Boolean)
    .join(" · ");
}
