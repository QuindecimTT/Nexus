// Asks Nexus for something the way a person could: from the window that is showing. A hidden page may be asleep until it is shown again.
module.exports = (app, p) => async (...a) => {
  const main = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible() && w.webContents.getURL().includes('view=main')));
  return ((!main && app.windows().find((w) => w.url().includes('view=sidebar'))) || p).evaluate((x) => window.nexus.call(...x), a);
};
