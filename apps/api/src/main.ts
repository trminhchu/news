import { triggerDeployIfNeeded } from './deployHook.js';
import { handleGetRequest, handlePostRequest } from './router.js';
import { setupSheets as runSetupSheets } from './repo/sheets.js';

function jsonOutput(payload: unknown): GoogleAppsScript.Content.TextOutput {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

export function doGet(e?: GoogleAppsScript.Events.DoGet): GoogleAppsScript.Content.TextOutput {
  const result = handleGetRequest(e?.parameter ?? {});
  return jsonOutput(result);
}

export function doPost(e?: GoogleAppsScript.Events.DoPost): GoogleAppsScript.Content.TextOutput {
  const rawBody = e?.postData?.contents ?? '';
  const result = handlePostRequest(rawBody);
  return jsonOutput(result);
}

export function setupSheets(): { seededCategories: number; seededArticles: number } {
  return runSetupSheets();
}

export function checkScheduledRebuild() {
  return triggerDeployIfNeeded();
}
