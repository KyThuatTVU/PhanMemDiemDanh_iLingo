/**
 * Điểm vào chính của Web App Google Apps Script (iLingGO_App).
 */

function doGet() {
  return HtmlService.createTemplateFromFile('frontend/Index')
    .evaluate()
    .setTitle(APP_CONFIG.APP_NAME + ' - Điểm Danh Học Viên')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Nhúng các tệp HTML/CSS/JS con vào Index.html.
 * Ví dụ: <?!= include('frontend/styles/Styles'); ?>
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}
