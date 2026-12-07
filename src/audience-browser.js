function audienceBrowserId(storageKey) {
  const day = new Date().toISOString().slice(0, 10);
  const saved = localStorage.getItem(storageKey);
  if (saved?.startsWith(day + ':')) return saved.slice(day.length + 1);
  const browser = crypto.randomUUID();
  localStorage.setItem(storageKey, day + ':' + browser);
  return browser;
}
