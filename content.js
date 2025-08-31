(() => {
  let toolbarAdded = false;

  function parseReportIdFromRow(row) {
    const idEl = row.querySelector('.Chips__text__9-zPTLMjSH');
    return idEl ? (idEl.textContent || '').trim() : null;
  }

  function addCheckboxToRow(row) {
    if (row.querySelector('.wb-report-checkbox')) return;
    const id = parseReportIdFromRow(row);
    if (!id) return;
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'wb-report-checkbox';
    cb.dataset.reportId = id;
    const firstCell = row.firstElementChild || row;
    firstCell.insertBefore(cb, firstCell.firstChild);
  }

  function ensureToolbar() {
      if (toolbarAdded) return;
      const bar = document.createElement('div');
      bar.id = 'wb-download-bar';
      bar.innerHTML = `
        <div id="wb-token-status" style="margin-bottom:6px;font-size:12px;color:#555;">
          Проверка токена...
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <button id="wb-select-all" class="wb-btn">Выделить все</button>
          <button id="wb-unselect-all" class="wb-btn">Снять выделение</button>
          <button id="wb-download-btn" class="wb-btn wb-primary">Скачать отчеты</button>
          <span id="wb-selected-count" class="wb-counter">0 выбрано</span>
        </div>
      `;
      bar.style.cssText = `
        position: fixed; bottom: 20px; right: 20px; z-index: 999999;
        background: #fff; border: 1px solid #ddd; border-radius: 8px;
        padding: 10px 12px; box-shadow: 0 4px 16px rgba(0,0,0,0.12);
        font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      `;
      document.body.appendChild(bar);

      const $count = bar.querySelector('#wb-selected-count');
      const refreshCount = () => {
        const n = document.querySelectorAll('.wb-report-checkbox:checked').length;
        $count.textContent = `${n} выбрано`;
      };

      bar.querySelector('#wb-select-all').addEventListener('click', () => {
        document.querySelectorAll('.wb-report-checkbox').forEach(cb => cb.checked = true);
        refreshCount();
      });
      bar.querySelector('#wb-unselect-all').addEventListener('click', () => {
        document.querySelectorAll('.wb-report-checkbox').forEach(cb => cb.checked = false);
        refreshCount();
      });
      bar.querySelector('#wb-download-btn').addEventListener('click', () => {
        const selected = Array.from(document.querySelectorAll('.wb-report-checkbox:checked'))
          .map(cb => cb.dataset.reportId)
          .filter(Boolean);

        if (selected.length === 0) {
          alert('Выберите хотя бы один отчет');
          return;
        }

        chrome.runtime.sendMessage({ action: 'downloadReports', ids: selected });
      });

      document.addEventListener('change', (e) => {
        if (e.target?.classList?.contains('wb-report-checkbox')) {
          refreshCount();
        }
      });

      // Функция обновления статуса токена
      function updateTokenStatus() {
        chrome.runtime.sendMessage({ action: 'checkToken' }, (resp) => {
          const el = document.getElementById('wb-token-status');
          if (!el) return;
          if (resp?.hasToken) {
            el.textContent = '✅ Токен AuthorizeV3 получен';
            el.style.color = 'green';
          } else {
            el.textContent = '❌ Токен AuthorizeV3 не получен';
            el.style.color = 'red';
          }
        });
      }

      // Проверяем сразу и каждые 5 секунд
      updateTokenStatus();
      setInterval(updateTokenStatus, 5000);

      toolbarAdded = true;
    }

  function process() {
    document.querySelectorAll('.Reports-table-row__Z2QO2UwUMF').forEach(addCheckboxToRow);
    ensureToolbar();
  }

  const observer = new MutationObserver(() => process());
  observer.observe(document.documentElement, { childList: true, subtree: true });

  process();
})();
