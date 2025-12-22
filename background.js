let authToken = null;
let rootVersion = 'v1.53.3'; // Default fallback
let cookieHeader = null;

importScripts('jszip.min.js');

// 1. Capture Headers
function captureTokens(details) {
  const hdrs = details.requestHeaders || [];
  const auth = hdrs.find(h => h.name.toLowerCase() === 'authorizev3')?.value;
  const root = hdrs.find(h => h.name.toLowerCase() === 'root-version')?.value;
  const cookie = hdrs.find(h => h.name.toLowerCase() === 'cookie')?.value;

  if (auth) authToken = auth;
  if (root) rootVersion = root;
  if (cookie) cookieHeader = cookie;
}

chrome.webRequest.onBeforeSendHeaders.addListener(
  captureTokens,
  { urls: ["https://seller-services.wildberries.ru/*"] },
  ["requestHeaders", "extraHeaders"]
);

// 2. Fetch Logic
async function fetchExcelFromReport(id) {
  const apiUrl = `https://seller-services.wildberries.ru/ns/reports/seller-wb-balance/api/v1/reports-weekly/${id}/details/archived-excel`;

  const resp = await fetch(apiUrl, {
    method: 'GET',
    headers: {
      'authorizev3': authToken,
      'root-version': rootVersion,
      ...(cookieHeader ? { 'cookie': cookieHeader } : {})
    },
    cache: 'no-store'
  });

  if (!resp.ok) throw new Error(`HTTP Error ${resp.status}`);

  const contentType = resp.headers.get('content-type') || '';
  let zipUint8;

  // WB иногда отдает JSON с base64, иногда бинарник
  if (contentType.includes('application/json')) {
    const data = await resp.json();
    if (!data?.data?.file) throw new Error('Empty file in response');
    zipUint8 = Uint8Array.from(atob(data.data.file), c => c.charCodeAt(0));
  } else {
    const blob = await resp.blob();
    zipUint8 = new Uint8Array(await blob.arrayBuffer());
  }

  // Распаковка
  const zip = await JSZip.loadAsync(zipUint8);
  const excelName = Object.keys(zip.files).find(name => name.toLowerCase().endsWith('.xlsx'));
  
  if (!excelName) throw new Error('Excel not found in ZIP');

  const excelBlob = await zip.files[excelName].async('blob');
  return {
    blob: excelBlob,
    filename: `${id}.xlsx`
  };
}

// 3. Helper: Convert Blob to DataURL manually (Service Workers don't support URL.createObjectURL reliably for downloads in all contexts)
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// 4. Message Handling
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Check Token
  if (message.action === 'checkToken') {
    sendResponse({ hasToken: !!authToken });
    return;
  }

  // Download Action
  if (message.action === 'downloadReports') {
    if (!authToken) {
      sendResponse({ error: 'Нет токена авторизации. Попробуйте обновить страницу WB.' });
      return;
    }

    const ids = message.ids;
    let completed = 0;
    let errors = 0;

    // Send immediate response so popup doesn't timeout
    sendResponse({ ok: true });

    (async () => {
      for (const id of ids) {
        try {
          const { blob, filename } = await fetchExcelFromReport(id);
          const url = await blobToDataUrl(blob);
          
          await chrome.downloads.download({
            url: url,
            filename: filename,
            saveAs: false,
            conflictAction: 'uniquify'
          });
          
          completed++;
        } catch (err) {
          console.error(`Failed ${id}:`, err);
          errors++;
        }

        // Report Progress to Content Script
        const percent = Math.round(((completed + errors) / ids.length) * 100);
        sendMessageToTab(sender.tab.id, { action: 'downloadProgress', percent });
      }

      sendMessageToTab(sender.tab.id, { action: 'downloadComplete', count: completed, errors });
    })();
    
    return true; // Keep channel open (technically not needed as we respond immediately above, but good practice)
  }
});

function sendMessageToTab(tabId, msg) {
  chrome.tabs.sendMessage(tabId, msg).catch(() => {}); // Ignore errors if tab closed
}