// Downloads are cancelled: a paper is not a file. The content script is told so the page can flag it.
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  try { chrome.downloads.cancel(item.id); } catch { /* already gone */ }
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (!tab.id) continue;
      chrome.tabs.sendMessage(tab.id, { mijharak: 'download-blocked' }).catch?.(() => undefined);
    }
  });
  return false;
});
