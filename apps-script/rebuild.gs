/**
 * Optional: adds a "サイト / Website" menu to the Google Sheet with a button that
 * rebuilds the website right away, instead of waiting up to 30 minutes.
 *
 * Setup (once, by whoever manages the GitHub repository):
 *  1. In the Sheet: Extensions → Apps Script. Paste this file in and save.
 *  2. On GitHub, create a fine-grained personal access token limited to this one
 *     repository with "Actions: Read and write" permission.
 *  3. In Apps Script: Project Settings → Script properties → add
 *       GITHUB_TOKEN = the token
 *       GITHUB_REPO  = owner/repo-name   (e.g. bostonutokyo/symposium-2027)
 *  4. Reload the Sheet. The menu appears; the first click asks for permission.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("サイト / Website")
    .addItem("今すぐ更新 / Update website now", "rebuildSite")
    .addToUi();
}

function rebuildSite() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty("GITHUB_TOKEN");
  const repo = props.getProperty("GITHUB_REPO");
  const ui = SpreadsheetApp.getUi();
  if (!token || !repo) {
    ui.alert("GITHUB_TOKEN / GITHUB_REPO が設定されていません。管理者に連絡してください。\nThe rebuild button is not set up yet.");
    return;
  }
  const res = UrlFetchApp.fetch(
    "https://api.github.com/repos/" + repo + "/actions/workflows/deploy.yml/dispatches",
    {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" },
      payload: JSON.stringify({ ref: "main" }),
      muteHttpExceptions: true,
    }
  );
  if (res.getResponseCode() === 204) {
    ui.alert("更新を開始しました。2〜3分後にサイトに反映されます。\nUpdate started. The website will change in 2–3 minutes.");
  } else {
    ui.alert("更新に失敗しました / Update failed (" + res.getResponseCode() + ")\n" + res.getContentText());
  }
}
