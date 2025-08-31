let authToken = null;
let rootVersion = null;
let cookieHeader = null;

// Подключаем JSZip (добавь jszip.min.js в папку расширения)
importScripts('jszip.min.js');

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

function fileNameFor(id, fallbackExt = 'xlsx') {
  return `${id}.${fallbackExt}`;
}

// --- Получаем ZIP и достаём Excel ---
async function fetchExcelFromReport({ id, token, rootVersion, cookie }) {
  const apiUrl = `https://seller-services.wildberries.ru/ns/reports/seller-wb-balance/api/v1/reports-weekly/${id}/details/archived-excel`;

  const resp = await fetch(apiUrl, {
    method: 'GET',
    headers: {
      'authorizev3': token,
      'root-version': rootVersion || 'v1.53.3',
      ...(cookie ? { 'cookie': cookie } : {})
    },
    credentials: 'include',
    cache: 'no-store'
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`HTTP ${resp.status} on meta: ${text.slice(0, 200)}`);
  }

  const contentType = resp.headers.get('content-type') || '';
  let zipUint8;

  if (contentType.includes('application/json')) {
    const data = await resp.json();
    if (!data?.data?.file) throw new Error('JSON не содержит поля file');
    zipUint8 = Uint8Array.from(atob(data.data.file), c => c.charCodeAt(0));
  } else {
    const blob = await resp.blob();
    zipUint8 = new Uint8Array(await blob.arrayBuffer());
  }

  // Читаем ZIP и ищем Excel
  const zip = await JSZip.loadAsync(zipUint8);
  const excelName = Object.keys(zip.files).find(name => name.toLowerCase().endsWith('.xlsx'));
  if (!excelName) throw new Error(`В архиве отчёта ${id} нет Excel-файла`);

  const excelBlob = await zip.files[excelName].async('blob');
  const excelDataUrl = await blobToDataUrl(excelBlob);

  return {
    dataUrl: excelDataUrl,
    suggestedName: `${id}.xlsx`
  };
}

// Blob → data:URL
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'checkToken') {
    sendResponse({ hasToken: !!authToken });
    return;
  }

  if (message.action !== 'downloadReports') return;

  if (!authToken) {
    sendResponse?.({ error: 'Нет токена AuthorizeV3 — откройте любой отчет' });
    return;
  }

  const token = authToken;
  const root = rootVersion || 'v1.53.3';

  (async () => {
    for (const id of message.ids) {
      try {
        const { dataUrl, suggestedName } = await fetchExcelFromReport({
          id,
          token,
          rootVersion: root,
          cookie: cookieHeader
        });

        await chrome.downloads.download({
          url: dataUrl,
          filename: suggestedName || fileNameFor(id, 'xlsx'),
          saveAs: false,
          conflictAction: 'uniquify'
        });

      } catch (err) {
        console.error(`Ошибка загрузки ${id}:`, err);
      }
    }
  })();

  sendResponse?.({ ok: true });
  return true;
});
